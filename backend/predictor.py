import os, joblib, numpy as np
from .utils import haversine
import math
from datetime import datetime
from typing import Dict, Optional, List, Tuple
import pickle

MODEL_PATH = os.path.join(os.path.dirname(__file__), '..', 'models', 'travel_time_model.pkl')
TRAFFIC_MODEL_PATH = os.path.join(os.path.dirname(__file__), '..', 'models', 'traffic_pattern_model.pkl')
DRIVER_EFFICIENCY_PATH = os.path.join(os.path.dirname(__file__), '..', 'models', 'driver_efficiency.pkl')

class Predictor:
    def __init__(self):
        self.model = None
        self.traffic_model = None
        self.driver_efficiency_data = {}
        self.load_models()
        
    def predict_leg_seconds(self, origin: Dict, dest: Dict, ts_iso: Optional[str] = None) -> float:
        """Enhanced prediction with multiple strategies and feature compatibility"""
        try:
            # Strategy 1: Use ML model if available
            if self.model is not None:
                try:
                    # Try enhanced features first
                    X_enhanced = self._make_enhanced_features(origin, dest, ts_iso)
                    
                    # Check if model expects enhanced features (11+) or legacy features (3)
                    if hasattr(self.model, 'n_features_in_'):
                        expected_features = self.model.n_features_in_
                    else:
                        # Try to infer from model type
                        expected_features = 3  # Default to legacy
                    
                    if expected_features <= 3:
                        # Use legacy features for old model
                        X = self._make_features(origin, dest, ts_iso)
                        pred = self.model.predict(X.reshape(1, -1))[0]
                    else:
                        # Use enhanced features for new model
                        pred = self.model.predict(X_enhanced.reshape(1, -1))[0]
                    
                    return max(5.0, float(pred))
                    
                except Exception as e:
                    print(f'Model predict error: {e}')
                    # Fall through to heuristic
            
            # Strategy 2: Enhanced heuristic prediction
            return self._enhanced_heuristic_prediction(origin, dest, ts_iso)
            
        except Exception as e:
            print(f"Prediction error: {e}")
            # Strategy 3: Simple fallback
            return self._simple_fallback(origin, dest)
        
    def load_models(self):
        """Load ML models with fallback to create default models"""
        # Load main travel time model
        if os.path.exists(MODEL_PATH):
            try:
                self.model = joblib.load(MODEL_PATH)
                print("ML travel time model loaded successfully")
            except Exception as e:
                print('Failed to load travel time model:', e)
                self.model = None
        else:
            print("No ML travel time model found, using enhanced heuristics")
            self.model = None
            
        # Load traffic pattern model
        if os.path.exists(TRAFFIC_MODEL_PATH):
            try:
                self.traffic_model = joblib.load(TRAFFIC_MODEL_PATH)
                print("Traffic pattern model loaded successfully")
            except Exception as e:
                print('Failed to load traffic model:', e)
                self.traffic_model = None
        else:
            print("No traffic pattern model found, using heuristics")
            self.traffic_model = None
            
        # Load driver efficiency data
        if os.path.exists(DRIVER_EFFICIENCY_PATH):
            try:
                with open(DRIVER_EFFICIENCY_PATH, 'rb') as f:
                    self.driver_efficiency_data = pickle.load(f)
                print("Driver efficiency data loaded successfully")
            except Exception as e:
                print('Failed to load driver efficiency data:', e)
                self.driver_efficiency_data = {}
    
    def predict_traffic_factor(self, origin: Dict, dest: Dict, ts_iso: Optional[str] = None) -> float:
        """ML-based traffic congestion factor prediction"""
        try:
            if self.traffic_model is not None:
                features = self._make_traffic_features(origin, dest, ts_iso)
                traffic_factor = self.traffic_model.predict(features.reshape(1, -1))[0]
                return max(0.5, min(2.5, traffic_factor))  # Clamp between 0.5x and 2.5x
            else:
                return self._heuristic_traffic_factor(ts_iso)
        except Exception as e:
            print(f"Traffic prediction error: {e}")
            return 1.0
    
    def predict_driver_efficiency(self, driver_id: str, route_complexity: float = 1.0) -> float:
        """ML-based driver efficiency scoring"""
        try:
            if driver_id in self.driver_efficiency_data:
                base_efficiency = self.driver_efficiency_data[driver_id]['efficiency_score']
                experience_factor = self.driver_efficiency_data[driver_id]['experience_months'] / 12.0
                complexity_penalty = max(0.8, 1.0 - (route_complexity - 1.0) * 0.1)
                return base_efficiency * (1 + experience_factor * 0.1) * complexity_penalty
            else:
                # New driver - average efficiency
                return 1.0
        except Exception as e:
            print(f"Driver efficiency prediction error: {e}")
            return 1.0
    
    def predict_delivery_window_violation_risk(self, route: List[Dict], time_windows: List[Tuple]) -> float:
        """ML-based prediction of time window violation risk"""
        try:
            total_risk = 0.0
            cumulative_time = 0.0
            
            for i, stop in enumerate(route[1:], 1):  # Skip depot
                if i < len(time_windows):
                    earliest, latest = time_windows[i]
                    
                    # Predict arrival time
                    if i > 1:
                        prev_stop = route[i-1]
                        travel_time = self.predict_leg_seconds(prev_stop, stop)
                        cumulative_time += travel_time + 300  # 5min service time
                    
                    # Calculate risk of being late
                    if cumulative_time > latest:
                        violation_amount = (cumulative_time - latest) / 3600.0  # Hours late
                        risk = min(1.0, violation_amount / 2.0)  # Max risk at 2+ hours late
                        total_risk += risk
                        
            return total_risk / max(1, len(route) - 1)
        except Exception as e:
            print(f"Time window violation risk prediction error: {e}")
            return 0.0
    
    def _make_traffic_features(self, origin: Dict, dest: Dict, ts_iso: Optional[str] = None) -> np.ndarray:
        """Create features for traffic prediction model"""
        features = []
        
        # Geographic features
        features.extend([origin['lat'], origin['lon'], dest['lat'], dest['lon']])
        
        # Distance feature
        dist_km = haversine(origin['lat'], origin['lon'], dest['lat'], dest['lon']) / 1000.0
        features.append(dist_km)
        
        # Time features
        if ts_iso:
            dt = datetime.fromisoformat(ts_iso)
        else:
            dt = datetime.now()
            
        features.extend([
            dt.hour,
            dt.weekday(),
            dt.minute / 60.0,  # Fractional hour
            1 if dt.weekday() >= 5 else 0,  # Weekend flag
        ])
        
        return np.array(features)
    
    def _heuristic_traffic_factor(self, ts_iso: Optional[str] = None) -> float:
        """Heuristic traffic factor when ML model not available"""
        if ts_iso:
            dt = datetime.fromisoformat(ts_iso)
        else:
            dt = datetime.now()
            
        hour = dt.hour
        dow = dt.weekday()
        
        # Peak hours have higher traffic
        if hour in [7, 8, 9, 17, 18, 19, 20]:
            factor = 1.8
        elif hour in [12, 13]:
            factor = 1.3
        elif hour in [22, 23, 0, 1, 2, 3, 4, 5]:
            factor = 0.7
        else:
            factor = 1.0
            
        # Weekend adjustment
        if dow in [5, 6]:
            factor *= 0.8
            
        return factor
    
    def _enhanced_heuristic_prediction(self, origin: Dict, dest: Dict, ts_iso: Optional[str] = None) -> float:
        """Enhanced heuristic considering multiple factors"""
        try:
            # Base distance calculation
            dist_km = haversine(origin['lat'], origin['lon'], dest['lat'], dest['lon']) / 1000.0
            
            # Handle zero distance case
            if dist_km < 0.001:  # Less than 1 meter
                return 5.0  # Minimum 5 seconds for same location
            
            # Time-based speed adjustments
            if ts_iso:
                dt = datetime.fromisoformat(ts_iso)
            else:
                dt = datetime.now()
            
            hour = dt.hour
            dow = dt.weekday()  # 0=Monday, 6=Sunday
            
            # Base speed (km/h) with time-of-day adjustments
            base_speed = 25.0  # Average urban speed
            
            # Peak hours adjustment (slower during rush hours)
            if hour in [7, 8, 9, 17, 18, 19, 20]:  # Morning and evening rush
                speed_factor = 0.6
            elif hour in [12, 13]:  # Lunch hour
                speed_factor = 0.8
            elif hour in [22, 23, 0, 1, 2, 3, 4, 5]:  # Night hours (faster)
                speed_factor = 1.3
            else:  # Regular hours
                speed_factor = 1.0
            
            # Weekend adjustment (generally faster)
            if dow in [5, 6]:  # Saturday, Sunday
                speed_factor *= 1.2
            
            # Distance-based adjustments
            if dist_km < 1.0:  # Very short distances
                speed_factor *= 0.7  # Account for stops, signals
                base_speed = 15.0
            elif dist_km > 10.0:  # Long distances
                speed_factor *= 1.1  # Highway portions
                base_speed = 35.0
            
            # Calculate effective speed
            effective_speed = base_speed * speed_factor
            
            # Calculate base travel time
            travel_time_hours = dist_km / effective_speed
            travel_time_seconds = travel_time_hours * 3600
            
            # Add fixed delays
            pickup_delay = 60  # 1 minute pickup time
            traffic_buffer = max(30, travel_time_seconds * 0.1)  # 10% buffer for traffic
            
            total_time = travel_time_seconds + pickup_delay + traffic_buffer
            
            # Geographic area adjustments (simplified)
            # You can enhance this with actual city/area data
            avg_lat = (origin['lat'] + dest['lat']) / 2
            avg_lon = (origin['lon'] + dest['lon']) / 2
            
            # Mumbai area adjustments (example coordinates)
            if 18.9 <= avg_lat <= 19.3 and 72.7 <= avg_lon <= 73.0:
                total_time *= 1.2  # Mumbai traffic factor
            
            # Ensure reasonable bounds (much more realistic)
            min_time = max(30.0, dist_km * 120)  # At least 2 minutes per km minimum  
            max_time = dist_km * 300  # At most 5 minutes per km (realistic urban max)
            
            result = max(min_time, min(total_time, max_time))
            
            print(f"Distance: {dist_km:.3f}km, Base time: {travel_time_seconds:.0f}s, Final: {result:.0f}s")
            return result
            
        except Exception as e:
            print(f"Enhanced heuristic error: {e}")
            return self._simple_fallback(origin, dest)
    
    def _simple_fallback(self, origin: Dict, dest: Dict) -> float:
        """Simple distance-based fallback with realistic times"""
        try:
            dist_km = haversine(origin['lat'], origin['lon'], dest['lat'], dest['lon']) / 1000.0
            
            # Handle zero distance
            if dist_km < 0.001:
                return 5.0
            
            # More realistic urban speed for short distances  
            default_speed_kmh = 25.0  # Improved urban speed
            travel_time_seconds = (dist_km / default_speed_kmh) * 3600
            
            # Reduced delays for better accuracy
            min_delay = 30  # 30 seconds minimum (reduced from 60)
            buffer = max(min_delay, travel_time_seconds * 0.1)  # 10% buffer (reduced from 15%)
            
            result = max(60.0, travel_time_seconds + buffer)  # Minimum 1 minute
            print(f"Fallback - Distance: {dist_km:.3f}km, Time: {result:.0f}s")
            return result
        except Exception as e:
            print(f"Fallback error: {e}")
            return 300.0  # 5-minute default instead of 600
    
    def _make_enhanced_features(self, origin: Dict, dest: Dict, ts_iso: Optional[str] = None) -> np.ndarray:
        """Create enhanced feature vector for ML model"""
        try:
            # Basic features
            dist_km = haversine(origin['lat'], origin['lon'], dest['lat'], dest['lon']) / 1000.0
            
            # Time features
            if ts_iso:
                dt = datetime.fromisoformat(ts_iso)
            else:
                dt = datetime.now()
            
            hour = dt.hour
            dow = dt.weekday()
            is_weekend = 1 if dow >= 5 else 0
            is_rush_hour = 1 if hour in [7, 8, 9, 17, 18, 19, 20] else 0
            is_night = 1 if hour in [22, 23, 0, 1, 2, 3, 4, 5] else 0
            
            # Geographic features
            lat_diff = abs(dest['lat'] - origin['lat'])
            lon_diff = abs(dest['lon'] - origin['lon'])
            avg_lat = (origin['lat'] + dest['lat']) / 2
            avg_lon = (origin['lon'] + dest['lon']) / 2
            
            # Direction features
            bearing = math.atan2(
                math.sin(math.radians(dest['lon'] - origin['lon'])) * math.cos(math.radians(dest['lat'])),
                math.cos(math.radians(origin['lat'])) * math.sin(math.radians(dest['lat'])) -
                math.sin(math.radians(origin['lat'])) * math.cos(math.radians(dest['lat'])) * 
                math.cos(math.radians(dest['lon'] - origin['lon']))
            )
            bearing_deg = math.degrees(bearing) % 360
            
            # Create feature vector
            features = np.array([
                dist_km,
                hour,
                dow,
                is_weekend,
                is_rush_hour,
                is_night,
                lat_diff,
                lon_diff,
                avg_lat,
                avg_lon,
                bearing_deg
            ], dtype=float)
            
            return features
            
        except Exception as e:
            print(f"Feature extraction error: {e}")
            # Fallback to basic features
            dist_km = haversine(origin['lat'], origin['lon'], dest['lat'], dest['lon']) / 1000.0
            hour = datetime.now().hour if not ts_iso else datetime.fromisoformat(ts_iso).hour
            dow = datetime.now().weekday() if not ts_iso else datetime.fromisoformat(ts_iso).weekday()
            return np.array([dist_km, hour, dow], dtype=float)
    
    def _make_features(self, origin: Dict, dest: Dict, ts_iso: Optional[str] = None) -> np.ndarray:
        """Legacy feature extraction for backward compatibility"""
        dist = haversine(origin['lat'], origin['lon'], dest['lat'], dest['lon'])
        if ts_iso:
            dt = datetime.fromisoformat(ts_iso)
        else:
            dt = datetime.now()
        hour = dt.hour
        dow = dt.weekday()
        return np.array([dist, hour, dow], dtype=float)
