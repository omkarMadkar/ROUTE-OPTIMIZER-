import os, joblib, numpy as np
from .utils import haversine
MODEL_PATH = os.path.join(os.path.dirname(__file__), '..', 'models', 'travel_time_model.pkl')

class Predictor:
    def __init__(self):
        self.model = None
        if os.path.exists(MODEL_PATH):
            try:
                self.model = joblib.load(MODEL_PATH)
            except Exception as e:
                print('Failed to load model:', e)
                self.model = None
    def predict_leg_seconds(self, origin, dest, ts_iso=None):
        # origin/dest dicts
        if self.model is not None:
            try:
                X = self._make_features(origin, dest, ts_iso)
                pred = self.model.predict(X.reshape(1,-1))[0]
                return max(5.0, float(pred))
            except Exception as e:
                print('Model predict error', e)
        # fallback
        dist = haversine(origin['lat'], origin['lon'], dest['lat'], dest['lon'])
        default_speed = 7.0
        return max(5.0, dist / default_speed)
    def _make_features(self, origin, dest, ts_iso):
        dist = haversine(origin['lat'], origin['lon'], dest['lat'], dest['lon'])
        from datetime import datetime
        if ts_iso:
            dt = datetime.fromisoformat(ts_iso)
        else:
            dt = datetime.now()
        hour = dt.hour; dow = dt.weekday()
        return np.array([dist, hour, dow], dtype=float)
