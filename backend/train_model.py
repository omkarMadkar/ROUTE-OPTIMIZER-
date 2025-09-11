import os, joblib, pandas as pd, numpy as np
from sklearn.model_selection import train_test_split
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.metrics import mean_absolute_error
from .utils import haversine

MODEL_DIR = os.path.join(os.path.dirname(__file__), '..', 'models')
MODEL_PATH = os.path.join(MODEL_DIR, 'travel_time_model.pkl')
os.makedirs(MODEL_DIR, exist_ok=True)

def featurize(df_raw: pd.DataFrame):
    df = df_raw.copy()

    # === schema mappings ===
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
        }
    ]
    for mapping in schema_map:
        overlap = set(mapping.keys()) & set(df.columns)
        if len(overlap) >= 3:
            df = df.rename(columns=mapping)

    required = {'origin_lat','origin_lon','dest_lat','dest_lon','duration_seconds'}
    if not required.issubset(df.columns):
        return None, None

    # === Clean numeric columns ===
    for col in ['origin_lat','origin_lon','dest_lat','dest_lon']:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    def parse_duration(x):
        try:
            if isinstance(x, str):
                x = x.lower().replace("mins","").replace("minutes","").replace("min","")
                if "-" in x:
                    parts = x.split("-")
                    return float(parts[0].strip())
                return float(x.strip())
            return float(x)
        except:
            return np.nan

    df['duration_seconds'] = df['duration_seconds'].apply(parse_duration)

    # Drop rows with missing values
    df = df.dropna(subset=['origin_lat','origin_lon','dest_lat','dest_lon','duration_seconds'])

    # Ensure float type
    df[['origin_lat','origin_lon','dest_lat','dest_lon','duration_seconds']] = df[['origin_lat','origin_lon','dest_lat','dest_lon','duration_seconds']].astype(float)

    # Convert minutes → seconds if needed
    if df['duration_seconds'].max() < 500:
        df['duration_seconds'] *= 60

    # === Feature engineering ===
    df['distance_m'] = df.apply(lambda r: haversine(r['origin_lat'], r['origin_lon'],
                                                    r['dest_lat'], r['dest_lon']), axis=1)

    if 'timestamp' in df.columns:
        df['ts'] = pd.to_datetime(df['timestamp'], errors='coerce')
        df['hour'] = df['ts'].dt.hour.fillna(12).astype(int)
        df['dow'] = df['ts'].dt.weekday.fillna(0).astype(int)
    else:
        df['hour'] = 12
        df['dow'] = 0

    X = df[['distance_m','hour','dow']].values
    y = df['duration_seconds'].values
    return X, y

def find_candidate():
    data_dir = os.path.join(os.path.dirname(__file__), '..', 'data')
    for fname in os.listdir(data_dir):
        if fname.lower().endswith('.csv'):
            path = os.path.join(data_dir, fname)
            try:
                tmp = pd.read_csv(path, low_memory=False)
                X, y = featurize(tmp)
                if X is not None:
                    print(f"✅ Using {fname} for training, rows={len(tmp)}")
                    return X, y
            except Exception as e:
                print(f"⚠️ Skipped {fname}: {e}")
                continue
    return None, None


def main():
    X, y = find_candidate()
    if X is None:
        print('❌ No suitable CSV found for training. Skipping.')
        return
    X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.2, random_state=42)
    model = GradientBoostingRegressor(n_estimators=300, learning_rate=0.05)
    model.fit(X_train, y_train)
    yhat = model.predict(X_val)
    print('📊 MAE:', mean_absolute_error(y_val, yhat))
    joblib.dump(model, MODEL_PATH)
    print('💾 Saved model to', MODEL_PATH)


if __name__ == '__main__':
    main()
