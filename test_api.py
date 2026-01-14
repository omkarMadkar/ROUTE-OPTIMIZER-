#!/usr/bin/env python3
import requests
import json

# Test the API response structure
url = "http://127.0.0.1:8000/plan-route"

# Sample data similar to what frontend sends
test_data = {
    "orders": [
        {
            "store_name": "Baner, Pune",
            "store_lat": 18.5592,
            "store_lon": 73.7797,
            "customer_name": "Balewadi, Pune", 
            "customer_lat": 18.5717,
            "customer_lon": 73.7562
        },
        {
            "store_name": "Katraj, Pune",
            "store_lat": 18.4487,
            "store_lon": 73.8516,
            "customer_name": "Kothrud, Pune",
            "customer_lat": 18.5033,
            "customer_lon": 73.8077
        }
    ],
    "num_riders": 2
}

try:
    print("Sending request to:", url)
    print("Request data:", json.dumps(test_data, indent=2))
    
    response = requests.post(url, json=test_data)
    print(f"\nResponse status: {response.status_code}")
    
    if response.ok:
        data = response.json()
        print("\nResponse structure:")
        print(f"- routes: {type(data.get('routes'))} with {len(data.get('routes', []))} items")
        
        if data.get('routes'):
            for i, route in enumerate(data['routes']):
                print(f"\nRoute {i+1}:")
                print(f"  - Type: {type(route)}")
                print(f"  - Keys: {list(route.keys()) if isinstance(route, dict) else 'Not a dict'}")
                
                if isinstance(route, dict):
                    # Check for detailed_stops
                    detailed_stops = route.get('detailed_stops', [])
                    locations = route.get('locations', [])
                    print(f"  - detailed_stops: {len(detailed_stops)} items")
                    print(f"  - locations: {len(locations)} items")
                    
                    if detailed_stops:
                        print(f"  - First detailed_stop keys: {list(detailed_stops[0].keys())}")
                    elif locations:
                        print(f"  - First location keys: {list(locations[0].keys())}")
                        
        print(f"\nFull response:")
        print(json.dumps(data, indent=2))
        
    else:
        print(f"Error: {response.text}")
        
except Exception as e:
    print(f"Error: {e}")