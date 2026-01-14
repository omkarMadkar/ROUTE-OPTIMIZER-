import requests
import pandas as pd
import numpy as np
import time
import random
from datetime import datetime, timedelta
from typing import List, Dict, Tuple
import json
import os

class TravelTimeDataScraper:
    """Web scraper to collect real travel time data for training ML models"""
    
    def __init__(self):
        self.pune_locations = [
            {'name': 'Katraj', 'lat': 18.4536, 'lon': 73.8563},
            {'name': 'Swargate', 'lat': 18.5005, 'lon': 73.8529},
            {'name': 'Kondhwa', 'lat': 18.4779, 'lon': 73.8941},
            {'name': 'Balewadi', 'lat': 18.5645, 'lon': 73.7824},
            {'name': 'Baner', 'lat': 18.5648, 'lon': 73.7798},
            {'name': 'Bhosari', 'lat': 18.6297, 'lon': 73.8470},
            {'name': 'Nashik Phata', 'lat': 18.6050, 'lon': 73.7965},
            {'name': 'Pune Station', 'lat': 18.5204, 'lon': 73.8567},
            {'name': 'Shivajinagar', 'lat': 18.5304, 'lon': 73.8567},
            {'name': 'Kothrud', 'lat': 18.5074, 'lon': 73.8077},
            {'name': 'Aundh', 'lat': 18.5584, 'lon': 73.8075},
            {'name': 'Viman Nagar', 'lat': 18.5679, 'lon': 73.9143},
            {'name': 'Hadapsar', 'lat': 18.5089, 'lon': 73.9260},
            {'name': 'Wagholi', 'lat': 18.5459, 'lon': 73.9666},
            {'name': 'Hinjewadi', 'lat': 18.5912, 'lon': 73.7389}
        ]
        
        self.data_file = os.path.join(os.path.dirname(__file__), '..', 'data', 'pune_travel_times.csv')
        os.makedirs(os.path.dirname(self.data_file), exist_ok=True)
    
    def generate_synthetic_realistic_data(self, num_samples: int = 1000) -> pd.DataFrame:
        """Generate realistic synthetic travel time data based on Pune geography"""
        
        data = []
        
        for _ in range(num_samples):
            # Random origin and destination
            origin = random.choice(self.pune_locations)
            destination = random.choice(self.pune_locations)
            
            if origin['name'] == destination['name']:
                continue
            
            # Random time
            base_time = datetime.now() - timedelta(days=random.randint(0, 365))
            hour = random.randint(0, 23)
            minute = random.randint(0, 59)
            timestamp = base_time.replace(hour=hour, minute=minute)
            
            # Calculate base distance
            distance_km = self._haversine_distance(
                origin['lat'], origin['lon'],
                destination['lat'], destination['lon']
            ) / 1000.0
            
            # Generate realistic travel time based on multiple factors
            travel_time = self._generate_realistic_travel_time(
                distance_km, hour, timestamp.weekday(), origin, destination
            )
            
            data.append({
                'origin_lat': origin['lat'],
                'origin_lon': origin['lon'],
                'dest_lat': destination['lat'],
                'dest_lon': destination['lon'],
                'origin_name': origin['name'],
                'dest_name': destination['name'],
                'distance_km': round(distance_km, 3),
                'duration_seconds': travel_time,
                'hour': hour,
                'day_of_week': timestamp.weekday(),
                'timestamp': timestamp.isoformat(),
                'is_weekend': 1 if timestamp.weekday() >= 5 else 0,
                'is_rush_hour': 1 if hour in [7, 8, 9, 17, 18, 19, 20] else 0,
                'is_night': 1 if hour in [22, 23, 0, 1, 2, 3, 4, 5] else 0
            })
        
        df = pd.DataFrame(data)
        df.to_csv(self.data_file, index=False)
        print(f"Generated {len(df)} realistic travel time records")
        return df
    
    def _haversine_distance(self, lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        """Calculate distance between two points using Haversine formula"""
        import math
        
        R = 6371000.0  # Earth radius in meters
        phi1 = math.radians(lat1)
        phi2 = math.radians(lat2)
        dphi = math.radians(lat2 - lat1)
        dlambda = math.radians(lon2 - lon1)
        
        a = (math.sin(dphi/2)**2 + 
             math.cos(phi1) * math.cos(phi2) * math.sin(dlambda/2)**2)
        return 2 * R * math.asin(math.sqrt(a))
    
    def _generate_realistic_travel_time(self, distance_km: float, hour: int, 
                                      day_of_week: int, origin: Dict, destination: Dict) -> float:
        """Generate realistic travel time based on Pune traffic patterns"""
        
        # Base speed calculations
        base_speed_kmh = 25.0  # Average Pune city speed
        
        # Time-of-day adjustments
        if hour in [7, 8, 9]:  # Morning rush
            speed_factor = 0.4  # Very slow
        elif hour in [17, 18, 19, 20]:  # Evening rush
            speed_factor = 0.5  # Slow
        elif hour in [12, 13]:  # Lunch time
            speed_factor = 0.7  # Moderate
        elif hour in [22, 23, 0, 1, 2, 3, 4, 5]:  # Night
            speed_factor = 1.4  # Fast
        else:  # Regular hours
            speed_factor = 0.8  # Normal
        
        # Weekend adjustments
        if day_of_week >= 5:  # Weekend
            speed_factor *= 1.2
        
        # Route-specific adjustments based on Pune geography
        origin_name = origin['name']
        dest_name = destination['name']
        
        # Major traffic corridors in Pune
        heavy_traffic_routes = [
            ('Katraj', 'Swargate'), ('Swargate', 'Pune Station'),
            ('Bhosari', 'Aundh'), ('Aundh', 'Baner'),
            ('Hinjewadi', 'Balewadi'), ('Viman Nagar', 'Hadapsar')
        ]
        
        if (origin_name, dest_name) in heavy_traffic_routes or (dest_name, origin_name) in heavy_traffic_routes:
            speed_factor *= 0.8  # Slower on heavy traffic routes
        
        # IT corridor adjustments (Hinjewadi, Baner, Aundh area)
        it_areas = ['Hinjewadi', 'Baner', 'Balewadi', 'Aundh']
        if origin_name in it_areas and dest_name in it_areas:
            if hour in [7, 8, 9, 17, 18, 19]:  # IT rush hours
                speed_factor *= 0.6  # Very congested
        
        # Distance-based adjustments
        if distance_km < 2.0:  # Short distances
            base_speed_kmh = 15.0  # Slower due to signals/stops
        elif distance_km > 15.0:  # Long distances
            base_speed_kmh = 35.0  # Some highway portions
        
        # Calculate travel time
        effective_speed = base_speed_kmh * speed_factor
        travel_time_hours = distance_km / effective_speed
        travel_time_seconds = travel_time_hours * 3600
        
        # Add realistic delays
        pickup_delay = random.uniform(30, 120)  # 30s to 2min pickup
        traffic_signals = distance_km * random.uniform(10, 30)  # Signal delays
        random_delay = random.uniform(0, 60)  # Random traffic
        
        total_time = travel_time_seconds + pickup_delay + traffic_signals + random_delay
        
        # Add some noise for realism
        noise_factor = random.uniform(0.9, 1.1)
        total_time *= noise_factor
        
        return max(60, total_time)  # Minimum 1 minute
    
    def create_comprehensive_dataset(self) -> str:
        """Create a comprehensive dataset for training"""
        print("🚀 Creating comprehensive Pune travel time dataset...")
        
        # Generate synthetic data
        df = self.generate_synthetic_realistic_data(2000)
        
        print(f"✅ Created dataset with {len(df)} records")
        print(f"💾 Saved to: {self.data_file}")
        
        # Display sample statistics
        print(f"\n📊 Dataset Statistics:")
        print(f"Distance range: {df['distance_km'].min():.2f} - {df['distance_km'].max():.2f} km")
        print(f"Time range: {df['duration_seconds'].min()/60:.1f} - {df['duration_seconds'].max()/60:.1f} minutes")
        print(f"Average speed: {(df['distance_km'] / (df['duration_seconds']/3600)).mean():.1f} km/h")
        
        return self.data_file

def create_pune_dataset():
    """Helper function to create dataset"""
    scraper = TravelTimeDataScraper()
    return scraper.create_comprehensive_dataset()

if __name__ == "__main__":
    create_pune_dataset()