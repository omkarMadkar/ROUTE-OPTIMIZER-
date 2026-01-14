import os, joblib, pandas as pd, numpy as np
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestRegressor, GradientBoostingRegressor
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from .utils import haversine
import math
from datetime import datetime
import pickle
import random

MODEL_DIR = os.path.join(os.path.dirname(__file__), '..', 'models')
MODEL_PATH = os.path.join(MODEL_DIR, 'travel_time_model.pkl')
SCALER_PATH = os.path.join(MODEL_DIR, 'feature_scaler.pkl')
os.makedirs(MODEL_DIR, exist_ok=True)

def enhanced_featurize(df_raw: pd.DataFrame):
    """Enhanced feature engineering with more sophisticated features"""
    df = df_raw.copy()

    # === Schema mappings ===
    schema_map = [
        {
            'Restaurant_latitude':'origin_lat',
            'Restaurant_longitude':'origin_lon',
            'Delivery_location_latitude':'dest_lat',
            'Delivery_location_longitude':'dest_lon',
            'TARGET':'duration_seconds'
        },
        {
            'store_lat':'origin_lat',
            'store_lon':'origin_lon',
            'customer_lat':'dest_lat',
            'customer_lon':'dest_lon',
            'time_min':'duration_seconds'
        },
        {
            'Restaurant Latitude':'origin_lat',
            'Restaurant Longitude':'origin_lon',
            'Delivery Latitude':'dest_lat',
            'Delivery Longitude':'dest_lon',
            'Delivery Time (min)':'duration_seconds'
        }
    ]
    
    for mapping in schema_map:
        overlap = set(mapping.keys()) & set(df.columns)
        if len(overlap) >= 3:
            df = df.rename(columns=mapping)
            break

    required = {'origin_lat','origin_lon','dest_lat','dest_lon','duration_seconds'}
    if not required.issubset(df.columns):
        print(f"Missing required columns. Available: {list(df.columns)}")
        return None, None

    # === Clean numeric columns ===
    for col in required:
        df[col] = pd.to_numeric(df[col], errors='coerce')
    
    # Remove invalid rows
    df = df.dropna(subset=required)
    df = df[df['duration_seconds'] > 0]
    
    # Convert minutes to seconds if needed
    if df['duration_seconds'].median() < 300:  # Likely in minutes
        df['duration_seconds'] *= 60
    
    # === Enhanced Feature Engineering ===
    
    # 1. Distance features
    df['distance_km'] = df.apply(
        lambda row: haversine(row['origin_lat'], row['origin_lon'], 
                             row['dest_lat'], row['dest_lon']) / 1000.0, 
        axis=1
    )
    
    # 2. Geographic features
    df['lat_diff'] = abs(df['dest_lat'] - df['origin_lat'])
    df['lon_diff'] = abs(df['dest_lon'] - df['origin_lon'])
    df['avg_lat'] = (df['origin_lat'] + df['dest_lat']) / 2
    df['avg_lon'] = (df['origin_lon'] + df['dest_lon']) / 2
    
    # 3. Direction/bearing features
    def calculate_bearing(row):
        lat1, lon1 = math.radians(row['origin_lat']), math.radians(row['origin_lon'])
        lat2, lon2 = math.radians(row['dest_lat']), math.radians(row['dest_lon'])
        
        dlon = lon2 - lon1
        y = math.sin(dlon) * math.cos(lat2)
        x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dlon)
        bearing = math.atan2(y, x)
        return math.degrees(bearing) % 360
    
    df['bearing'] = df.apply(calculate_bearing, axis=1)
    
    # 4. Time-based features (if timestamp available)
    if 'timestamp' in df.columns or 'order_time' in df.columns:
        time_col = 'timestamp' if 'timestamp' in df.columns else 'order_time'
        df['datetime'] = pd.to_datetime(df[time_col], errors='coerce')
        df['hour'] = df['datetime'].dt.hour
        df['day_of_week'] = df['datetime'].dt.dayofweek
        df['is_weekend'] = (df['day_of_week'] >= 5).astype(int)
        df['is_rush_hour'] = df['hour'].apply(lambda x: 1 if x in [7,8,9,17,18,19,20] else 0)
        df['is_night'] = df['hour'].apply(lambda x: 1 if x in [22,23,0,1,2,3,4,5] else 0)
    else:
        # Create default time features for current time
        now = datetime.now()
        df['hour'] = now.hour
        df['day_of_week'] = now.weekday()
        df['is_weekend'] = 1 if now.weekday() >= 5 else 0
        df['is_rush_hour'] = 1 if now.hour in [7,8,9,17,18,19,20] else 0
        df['is_night'] = 1 if now.hour in [22,23,0,1,2,3,4,5] else 0
    
    # 5. Derived features
    df['speed_kmh'] = df['distance_km'] / (df['duration_seconds'] / 3600)
    df['distance_squared'] = df['distance_km'] ** 2
    df['distance_log'] = np.log1p(df['distance_km'])
    
    # 6. Area-based features (simplified city detection)
    # Mumbai area: roughly 18.9-19.3 lat, 72.7-73.0 lon
    df['in_mumbai'] = ((df['avg_lat'].between(18.9, 19.3)) & 
                       (df['avg_lon'].between(72.7, 73.0))).astype(int)
    
    # Remove outliers
    speed_q99 = df['speed_kmh'].quantile(0.99)
    speed_q01 = df['speed_kmh'].quantile(0.01)
    df = df[(df['speed_kmh'] >= speed_q01) & (df['speed_kmh'] <= speed_q99)]
    
    # Feature selection
    feature_cols = [
        'distance_km', 'hour', 'day_of_week', 'is_weekend', 'is_rush_hour', 'is_night',
        'lat_diff', 'lon_diff', 'avg_lat', 'avg_lon', 'bearing',
        'distance_squared', 'distance_log', 'in_mumbai'
    ]
    
    # Ensure all feature columns exist
    for col in feature_cols:
        if col not in df.columns:
            df[col] = 0
    
    X = df[feature_cols].values
    y = df['duration_seconds'].values
    
    return X, y

def find_candidate():
    """Find suitable CSV file for training and return processed features"""
    data_dir = os.path.join(os.path.dirname(__file__), '..', 'data')
    
    for fname in os.listdir(data_dir):
        if fname.lower().endswith('.csv'):
            path = os.path.join(data_dir, fname)
            try:
                print(f"Trying to load {fname}...")
                df = pd.read_csv(path, low_memory=False)
                print(f"Loaded {fname} with {len(df)} rows and columns: {list(df.columns)}")
                
                X, y = enhanced_featurize(df)
                if X is not None and len(X) > 10:
                    print(f"✅ Using {fname} for training, rows={len(X)}, features={X.shape[1]}")
                    return X, y, fname
                else:
                    print(f"⚠️ {fname} doesn't have suitable data structure")
            except Exception as e:
                print(f"⚠️ Skipped {fname}: {e}")
                continue
    
    return None, None, None

def create_enhanced_model_pipeline():
    """Create an enhanced ML pipeline with multiple algorithms"""
    # Try Random Forest first (often better for this type of data)
    rf_model = RandomForestRegressor(
        n_estimators=200,
        max_depth=15,
        min_samples_split=5,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1
    )
    
    # Gradient Boosting as alternative
    gb_model = GradientBoostingRegressor(
        n_estimators=200,
        learning_rate=0.1,
        max_depth=8,
        random_state=42
    )
    
    return rf_model, gb_model

def evaluate_model(model, X_val, y_val, model_name="Model"):
    """Comprehensive model evaluation"""
    y_pred = model.predict(X_val)
    
    mae = mean_absolute_error(y_val, y_pred)
    mse = mean_squared_error(y_val, y_pred)
    rmse = np.sqrt(mse)
    r2 = r2_score(y_val, y_pred)
    
    # Calculate percentage error
    mape = np.mean(np.abs((y_val - y_pred) / y_val)) * 100
    
    print(f"\n{model_name} Performance:")
    print(f"  MAE: {mae:.2f} seconds ({mae/60:.2f} minutes)")
    print(f"  RMSE: {rmse:.2f} seconds ({rmse/60:.2f} minutes)")
    print(f"  R²: {r2:.4f}")
    print(f"  MAPE: {mape:.2f}%")
    
    return {'mae': mae, 'rmse': rmse, 'r2': r2, 'mape': mape}

def main():
    """Enhanced training with automatic dataset creation and better model selection"""
    print("🚀 Starting enhanced ML model training...")
    
    # Step 1: Try to create/update dataset if needed
    try:
        from .web_scraper import create_pune_dataset
        dataset_path = create_pune_dataset()
        print(f"✅ Dataset created/updated: {dataset_path}")
    except Exception as e:
        print(f"⚠️ Could not create new dataset: {e}")
        print("📝 Proceeding with existing data...")
    
    # Step 2: Find and process training data
    X, y, dataset_name = find_candidate()
    if X is None:
        print('❌ No suitable CSV found for training.')
        print('📝 Available CSV files should have columns for:')
        print('   - Origin coordinates (lat/lon)')
        print('   - Destination coordinates (lat/lon)')  
        print('   - Travel time/duration')
        return
    
    print(f"\n📊 Dataset: {dataset_name}")
    print(f"   Samples: {len(X)}")
    print(f"   Features: {X.shape[1]}")
    print(f"   Target range: {y.min():.0f}s - {y.max():.0f}s ({y.min()/60:.1f}min - {y.max()/60:.1f}min)")
    
    # Step 3: Train both simple and enhanced models
    X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.2, random_state=42)
    
    # Train simple 3-feature model for backward compatibility
    simple_model = _train_simple_model(X_train, X_val, y_train, y_val)
    
    # Train enhanced model if we have enough features
    if X.shape[1] >= 11:
        enhanced_model = _train_enhanced_model(X_train, X_val, y_train, y_val)
        
        # Compare models and save the better one
        simple_mae = mean_absolute_error(y_val, simple_model.predict(X_val[:, :3]))
        enhanced_mae = mean_absolute_error(y_val, enhanced_model.predict(X_val))
        
        if enhanced_mae < simple_mae:
            best_model = enhanced_model
            best_name = "Enhanced"
            print(f"\n🏆 Best model: Enhanced (MAE: {enhanced_mae:.1f}s vs Simple: {simple_mae:.1f}s)")
        else:
            best_model = simple_model
            best_name = "Simple"
            print(f"\n🏆 Best model: Simple (MAE: {simple_mae:.1f}s vs Enhanced: {enhanced_mae:.1f}s)")
    else:
        best_model = simple_model
        best_name = "Simple"
        print(f"\n🏆 Using Simple model (only {X.shape[1]} features available)")
    
    # Save the best model
    joblib.dump(best_model, MODEL_PATH)
    print(f'\n💾 Saved {best_name} model to {MODEL_PATH}')
    
    # Feature importance
    if hasattr(best_model, 'feature_importances_'):
        _display_feature_importance(best_model, X.shape[1])
    
    print('\n✅ Training completed successfully!')
    return best_model

def _train_simple_model(X_train, X_val, y_train, y_val):
    """Train simple 3-feature model for compatibility"""
    print("\n🔄 Training Simple 3-feature model (distance, hour, day_of_week)...")
    
    # Use only first 3 features
    X_train_simple = X_train[:, :3]
    X_val_simple = X_val[:, :3]
    
    model = GradientBoostingRegressor(
        n_estimators=100,
        learning_rate=0.1,
        max_depth=6,
        random_state=42
    )
    
    model.fit(X_train_simple, y_train)
    y_pred = model.predict(X_val_simple)
    
    mae = mean_absolute_error(y_val, y_pred)
    rmse = np.sqrt(mean_squared_error(y_val, y_pred))
    r2 = r2_score(y_val, y_pred)
    
    print(f"  Simple Model Performance:")
    print(f"    MAE: {mae:.1f}s ({mae/60:.1f}min)")
    print(f"    RMSE: {rmse:.1f}s ({rmse/60:.1f}min)")
    print(f"    R²: {r2:.4f}")
    
    return model

def _train_enhanced_model(X_train, X_val, y_train, y_val):
    """Train enhanced model with all features"""
    print("\n🔄 Training Enhanced multi-feature model...")
    
    # Try Random Forest for enhanced model
    model = RandomForestRegressor(
        n_estimators=150,
        max_depth=12,
        min_samples_split=5,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1
    )
    
    model.fit(X_train, y_train)
    y_pred = model.predict(X_val)
    
    mae = mean_absolute_error(y_val, y_pred)
    rmse = np.sqrt(mean_squared_error(y_val, y_pred))
    r2 = r2_score(y_val, y_pred)
    
    print(f"  Enhanced Model Performance:")
    print(f"    MAE: {mae:.1f}s ({mae/60:.1f}min)")
    print(f"    RMSE: {rmse:.1f}s ({rmse/60:.1f}min)")
    print(f"    R²: {r2:.4f}")
    
    return model

def _display_feature_importance(model, num_features):
    """Display feature importance"""
    if hasattr(model, 'feature_importances_'):
        feature_names = [
            'distance_km', 'hour', 'day_of_week', 'is_weekend', 'is_rush_hour', 'is_night',
            'lat_diff', 'lon_diff', 'avg_lat', 'avg_lon', 'bearing',
            'distance_squared', 'distance_log', 'in_mumbai'
        ]
        
        importances = model.feature_importances_
        feature_importance = list(zip(feature_names[:min(len(importances), num_features)], importances))
        feature_importance.sort(key=lambda x: x[1], reverse=True)
        
        print("\n📈 Top Feature Importances:")
        for i, (name, importance) in enumerate(feature_importance[:8]):
            print(f"   {i+1}. {name}: {importance:.4f}")

def create_and_train_model():
    """API endpoint helper"""
    return main()

def train_traffic_model():
    """Train ML model for traffic pattern prediction"""
    print("🚦 Training traffic pattern model...")
    
    # Generate synthetic traffic data for training
    import numpy as np
    from datetime import datetime, timedelta
    
    # Create synthetic traffic data with realistic patterns
    data = []
    base_date = datetime.now() - timedelta(days=30)
    
    for day in range(30):  # 30 days of data
        current_date = base_date + timedelta(days=day)
        
        for hour in range(24):
            for _ in range(50):  # 50 samples per hour
                # Base traffic factor
                traffic_factor = 1.0
                
                # Time-based patterns
                if hour in [7, 8, 9, 17, 18, 19, 20]:  # Rush hours
                    traffic_factor = np.random.normal(1.8, 0.3)
                elif hour in [12, 13]:  # Lunch hour
                    traffic_factor = np.random.normal(1.3, 0.2)
                elif hour in [22, 23, 0, 1, 2, 3, 4, 5]:  # Night
                    traffic_factor = np.random.normal(0.7, 0.15)
                else:
                    traffic_factor = np.random.normal(1.0, 0.2)
                
                # Weekend adjustment
                if current_date.weekday() >= 5:
                    traffic_factor *= 0.8
                
                # Location factors (simulate different areas)
                lat = np.random.uniform(18.4, 18.6)  # Pune area
                lon = np.random.uniform(73.7, 73.9)
                distance = np.random.uniform(0.5, 20.0)  # km
                
                data.append({
                    'origin_lat': lat + np.random.uniform(-0.01, 0.01),
                    'origin_lon': lon + np.random.uniform(-0.01, 0.01),
                    'dest_lat': lat + np.random.uniform(-0.02, 0.02),
                    'dest_lon': lon + np.random.uniform(-0.02, 0.02),
                    'distance_km': distance,
                    'hour': hour,
                    'weekday': current_date.weekday(),
                    'is_weekend': 1 if current_date.weekday() >= 5 else 0,
                    'traffic_factor': max(0.3, min(3.0, traffic_factor))
                })
    
    # Train model
    df = pd.DataFrame(data)
    
    # Features
    X = df[['origin_lat', 'origin_lon', 'dest_lat', 'dest_lon', 'distance_km', 
            'hour', 'weekday', 'hour', 'is_weekend']].values
    y = df['traffic_factor'].values
    
    # Split and train
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
    
    model = RandomForestRegressor(n_estimators=100, random_state=42)
    model.fit(X_train, y_train)
    
    # Evaluate
    y_pred = model.predict(X_test)
    mae = mean_absolute_error(y_test, y_pred)
    print(f"Traffic model MAE: {mae:.4f}")
    
    # Save model
    os.makedirs(MODEL_DIR, exist_ok=True)
    traffic_model_path = os.path.join(MODEL_DIR, 'traffic_pattern_model.pkl')
    joblib.dump(model, traffic_model_path)
    
    print(f"✅ Traffic pattern model saved to {traffic_model_path}")
    return model

def train_driver_efficiency_model():
    """Train ML model for driver efficiency scoring"""
    print("👨‍💼 Training driver efficiency model...")
    
    # Generate synthetic driver data
    import pickle
    
    driver_data = {}
    
    # Create 20 synthetic drivers with varying performance
    driver_names = [
        "Raj Sharma", "Amit Patel", "Priya Singh", "Rahul Kumar", "Sneha Gupta",
        "Vikram Joshi", "Anita Reddy", "Suresh Mehta", "Kavita Nair", "Ravi Desai",
        "Pooja Agarwal", "Manoj Tiwari", "Sunita Rao", "Deepak Pandey", "Neha Kapoor",
        "Santosh Yadav", "Rekha Bhatia", "Ajay Mishra", "Divya Srivastava", "Prakash Jain"
    ]
    
    for i, name in enumerate(driver_names):
        driver_id = f"driver_{i+1:03d}"
        
        # Generate realistic driver metrics
        experience_months = np.random.randint(6, 60)  # 6 months to 5 years
        
        # Efficiency based on experience (with some randomness)
        base_efficiency = min(1.5, 0.6 + (experience_months / 60.0) * 0.4 + np.random.normal(0, 0.1))
        efficiency_score = max(0.4, base_efficiency)
        
        # Delivery success rate
        success_rate = min(0.98, 0.75 + (efficiency_score - 0.6) * 0.5 + np.random.uniform(-0.05, 0.05))
        
        # Average delivery time (relative to expected)
        avg_delivery_ratio = max(0.7, 1.3 - efficiency_score * 0.6 + np.random.normal(0, 0.1))
        
        driver_data[driver_id] = {
            'name': name,
            'efficiency_score': round(efficiency_score, 3),
            'experience_months': experience_months,
            'success_rate': round(success_rate, 3),
            'avg_delivery_ratio': round(avg_delivery_ratio, 3),
            'total_deliveries': np.random.randint(200, 2000),
            'preferred_areas': np.random.choice(['Baner', 'Kothrud', 'Viman Nagar', 'Hadapsar', 'Wakad'], 
                                             size=np.random.randint(1, 3), replace=False).tolist()
        }
    
    # Save driver efficiency data
    os.makedirs(MODEL_DIR, exist_ok=True)
    driver_efficiency_path = os.path.join(MODEL_DIR, 'driver_efficiency.pkl')
    
    with open(driver_efficiency_path, 'wb') as f:
        pickle.dump(driver_data, f)
    
    print(f"✅ Driver efficiency data saved to {driver_efficiency_path}")
    print(f"Generated data for {len(driver_data)} drivers")
    
    return driver_data
    """Train ML model for traffic pattern prediction"""
    print("🚦 Training traffic pattern model...")
    
    # Generate synthetic traffic data for training
    traffic_data = _generate_traffic_training_data()
    
    if traffic_data is None or len(traffic_data) < 100:
        print("❌ Insufficient traffic data for training")
        return None
    
    # Prepare features and target
    X = traffic_data[['lat_orig', 'lon_orig', 'lat_dest', 'lon_dest', 'distance_km', 
                     'hour', 'day_of_week', 'minute_fraction', 'is_weekend']].values
    y = traffic_data['traffic_factor'].values
    
    # Split data
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
    
    # Train model
    model = RandomForestRegressor(n_estimators=100, random_state=42, n_jobs=-1)
    model.fit(X_train, y_train)
    
    # Evaluate
    y_pred = model.predict(X_test)
    mae = mean_absolute_error(y_test, y_pred)
    r2 = r2_score(y_test, y_pred)
    
    print(f"Traffic Model Performance - MAE: {mae:.3f}, R²: {r2:.3f}")
    
    # Save model
    traffic_model_path = os.path.join(MODEL_DIR, 'traffic_pattern_model.pkl')
    joblib.dump(model, traffic_model_path)
    print(f"✅ Traffic model saved to {traffic_model_path}")
    
    return model

def train_driver_efficiency_model():
    """Train driver efficiency scoring system"""
    print("👨‍💼 Training driver efficiency model...")
    
    # Generate synthetic driver performance data
    driver_data = _generate_driver_training_data()
    
    # Save driver efficiency data
    driver_efficiency_path = os.path.join(MODEL_DIR, 'driver_efficiency.pkl')
    with open(driver_efficiency_path, 'wb') as f:
        pickle.dump(driver_data, f)
    
    print(f"✅ Driver efficiency data saved to {driver_efficiency_path}")
    print(f"📊 Trained efficiency profiles for {len(driver_data)} drivers")
    
    return driver_data

def _generate_traffic_training_data():
    """Generate synthetic traffic pattern training data"""
    print("Generating synthetic traffic training data...")
    
    data = []
    
    # Pune coordinates range
    lat_min, lat_max = 18.4, 18.65
    lon_min, lon_max = 73.7, 74.0
    
    for _ in range(2000):
        # Random origin and destination in Pune
        lat_orig = random.uniform(lat_min, lat_max)
        lon_orig = random.uniform(lon_min, lon_max)
        lat_dest = random.uniform(lat_min, lat_max)
        lon_dest = random.uniform(lon_min, lon_max)
        
        # Calculate distance
        distance_km = haversine(lat_orig, lon_orig, lat_dest, lon_dest) / 1000.0
        
        # Random time
        hour = random.randint(0, 23)
        day_of_week = random.randint(0, 6)
        minute_fraction = random.random()
        is_weekend = 1 if day_of_week >= 5 else 0
        
        # Calculate traffic factor based on time patterns
        base_factor = 1.0
        
        # Peak hours have higher traffic
        if hour in [7, 8, 9, 17, 18, 19, 20]:
            base_factor = 1.8 + random.uniform(-0.3, 0.3)
        elif hour in [12, 13]:
            base_factor = 1.3 + random.uniform(-0.2, 0.2)
        elif hour in [22, 23, 0, 1, 2, 3, 4, 5]:
            base_factor = 0.7 + random.uniform(-0.1, 0.1)
        else:
            base_factor = 1.0 + random.uniform(-0.2, 0.2)
        
        # Weekend adjustment
        if is_weekend:
            base_factor *= 0.8
        
        # Distance-based adjustment (longer routes have more variability)
        if distance_km > 10:
            base_factor += random.uniform(-0.2, 0.4)
        
        # Clamp values
        traffic_factor = max(0.4, min(2.8, base_factor))
        
        data.append({
            'lat_orig': lat_orig,
            'lon_orig': lon_orig,
            'lat_dest': lat_dest,
            'lon_dest': lon_dest,
            'distance_km': distance_km,
            'hour': hour,
            'day_of_week': day_of_week,
            'minute_fraction': minute_fraction,
            'is_weekend': is_weekend,
            'traffic_factor': traffic_factor
        })
    
    return pd.DataFrame(data)

def _generate_driver_training_data():
    """Generate synthetic driver efficiency training data"""
    print("Generating synthetic driver efficiency data...")
    
    driver_names = [
        "Rajesh Kumar", "Amit Sharma", "Suresh Patil", "Mohan Desai", "Vijay Singh",
        "Prakash Jadhav", "Santosh More", "Ravi Kulkarni", "Deepak Pawar", "Ajay Bhosale",
        "Sachin Gaikwad", "Manoj Shinde", "Pradeep Khot", "Ganesh Mahajan", "Rohit Joshi"
    ]
    
    driver_data = {}
    
    for i, name in enumerate(driver_names):
        driver_id = f"driver_{i+1:03d}"
        
        # Generate random but realistic efficiency metrics
        base_efficiency = random.uniform(0.7, 1.3)
        experience_months = random.randint(6, 60)
        
        # More experienced drivers tend to be more efficient
        experience_bonus = min(0.3, experience_months / 60.0 * 0.2)
        final_efficiency = base_efficiency + experience_bonus
        
        driver_data[driver_id] = {
            'name': name,
            'efficiency_score': round(final_efficiency, 2),
            'experience_months': experience_months,
            'total_deliveries': random.randint(500, 5000),
            'average_delivery_time': random.uniform(15, 35),  # minutes
            'customer_rating': random.uniform(3.5, 5.0),
            'on_time_percentage': random.uniform(75, 98),
            'preferred_areas': random.sample(['Baner', 'Wakad', 'Hinjewadi', 'Katraj', 'Kondhwa', 'Kothrud'], 
                                           random.randint(1, 3))
        }
    
    return driver_data

if __name__ == '__main__':
    main()
