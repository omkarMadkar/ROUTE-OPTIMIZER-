import requests
import time
import os
from typing import Dict, Optional, List
import json

class GeocodeService:
    def __init__(self, google_api_key: str = None):
        self.google_api_key = google_api_key or os.getenv('GOOGLE_MAPS_API_KEY')
        self.base_urls = [
            "https://nominatim.openstreetmap.org/search",
            "https://api.mapbox.com/geocoding/v5/mapbox.places",
            "https://maps.googleapis.com/maps/api/geocode/json"
        ]
        
    def geocode_address(self, address: str, city: str = "Pune", country: str = "India") -> Optional[Dict]:
        """Convert address to coordinates using multiple geocoding services"""
        
        # Clean and format the address
        full_address = f"{address}, {city}, {country}"
        
        # Try Google Maps first if API key is available (most accurate)
        if self.google_api_key:
            coords = self._geocode_google_maps(full_address)
            if coords:
                return coords
        
        # Try OpenStreetMap Nominatim (free, no API key needed)
        coords = self._geocode_nominatim(full_address)
        if coords:
            return coords
            
        # Try with just the address in Pune
        pune_address = f"{address}, Pune"
        if self.google_api_key:
            coords = self._geocode_google_maps(pune_address)
            if coords:
                return coords
                
        coords = self._geocode_nominatim(pune_address)
        if coords:
            return coords
            
        # Fallback: try to extract known Pune locations
        coords = self._geocode_known_locations(address)
        if coords:
            return coords
            
        return None
    
    def _geocode_google_maps(self, address: str) -> Optional[Dict]:
        """Geocode using Google Maps Geocoding API"""
        if not self.google_api_key:
            return None
            
        try:
            params = {
                'address': address,
                'key': self.google_api_key,
                'region': 'IN',  # Bias towards India
                'components': 'country:IN'  # Restrict to India
            }
            
            response = requests.get(
                'https://maps.googleapis.com/maps/api/geocode/json',
                params=params,
                timeout=10
            )
            response.raise_for_status()
            
            data = response.json()
            
            if data['status'] == 'OK' and data['results']:
                result = data['results'][0]
                location = result['geometry']['location']
                
                # Extract address components
                components = result.get('address_components', [])
                formatted_address = result.get('formatted_address', address)
                
                return {
                    'lat': location['lat'],
                    'lon': location['lng'],
                    'display_name': formatted_address,
                    'confidence': 0.95,  # Google Maps is highly accurate
                    'source': 'google_maps',
                    'address_components': components
                }
            
            return None
            
        except Exception as e:
            print(f"Google Maps geocoding failed: {e}")
            return None
    
    def _geocode_nominatim(self, address: str) -> Optional[Dict]:
        """Geocode using OpenStreetMap Nominatim"""
        try:
            params = {
                'q': address,
                'format': 'json',
                'limit': 1,
                'addressdetails': 1,
                'countrycodes': 'IN'
            }
            
            headers = {
                'User-Agent': 'RouteOptimizationApp/1.0'
            }
            
            response = requests.get(
                "https://nominatim.openstreetmap.org/search",
                params=params,
                headers=headers,
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                if data and len(data) > 0:
                    result = data[0]
                    return {
                        'lat': float(result['lat']),
                        'lon': float(result['lon']),
                        'display_name': result.get('display_name', address),
                        'confidence': self._calculate_confidence(result, address)
                    }
                    
            time.sleep(1)  # Rate limiting for Nominatim
            
        except Exception as e:
            print(f"Nominatim geocoding error: {e}")
            
        return None
    
    def _geocode_known_locations(self, address: str) -> Optional[Dict]:
        """Fallback geocoding for known Pune locations"""
        
        # Known Pune locations with coordinates - Enhanced accuracy
        known_locations = {
            # Major areas with precise coordinates
            'katraj': {'lat': 18.4493, 'lon': 73.8564},
            'kondhwa': {'lat': 18.4686, 'lon': 73.8877},
            'swargate': {'lat': 18.5004, 'lon': 73.8529},
            'balewadi': {'lat': 18.5643, 'lon': 73.7710},
            'baner': {'lat': 18.5607, 'lon': 73.7786},
            'kothrud': {'lat': 18.5074, 'lon': 73.8077},
            'aundh': {'lat': 18.5595, 'lon': 73.8075},
            'viman nagar': {'lat': 18.5679, 'lon': 73.9143},
            'koregaon park': {'lat': 18.5444, 'lon': 73.8978},
            'camp': {'lat': 18.5137, 'lon': 73.8770},
            'shivajinagar': {'lat': 18.5300, 'lon': 73.8500},
            'deccan': {'lat': 18.5188, 'lon': 73.8467},
            'pune station': {'lat': 18.5314, 'lon': 73.8737},
            'hadapsar': {'lat': 18.5089, 'lon': 73.9260},
            'magarpatta': {'lat': 18.5142, 'lon': 73.9285},
            'hinjewadi': {'lat': 18.5913, 'lon': 73.7389},
            'wakad': {'lat': 18.5975, 'lon': 73.7423},
            'pimpri': {'lat': 18.6298, 'lon': 73.8054},
            'chinchwad': {'lat': 18.6479, 'lon': 73.8019},
            'bhosari': {'lat': 18.6297, 'lon': 73.8470},
            'nashik phata': {'lat': 18.6297, 'lon': 73.8470},
            'kasba peth': {'lat': 18.5219, 'lon': 73.8583},
            'yewalewadi': {'lat': 18.4358, 'lon': 73.8964},
            'kharadi': {'lat': 18.5516, 'lon': 73.9471},
            'undri': {'lat': 18.4729, 'lon': 73.9380},
            'wanowrie': {'lat': 18.4967, 'lon': 73.8774},
            'bibvewadi': {'lat': 18.4793, 'lon': 73.8654},
            'sinhagad road': {'lat': 18.4632, 'lon': 73.8055},
            'karve nagar': {'lat': 18.4832, 'lon': 73.8217},
            'bavdhan': {'lat': 18.5158, 'lon': 73.7814},
            'pashan': {'lat': 18.5368, 'lon': 73.8022},
            'sus': {'lat': 18.5741, 'lon': 73.7685},
            'manjri': {'lat': 18.4934, 'lon': 73.9971},
            'lohegaon': {'lat': 18.5823, 'lon': 73.9197},
            'yerawada': {'lat': 18.5590, 'lon': 73.8803},
            'khadki': {'lat': 18.5632, 'lon': 73.8354},
            'warje': {'lat': 18.4813, 'lon': 73.8014},
            'dhayari': {'lat': 18.4421, 'lon': 73.8011},
            'narhe': {'lat': 18.4714, 'lon': 73.7693},
            'pirangut': {'lat': 18.4874, 'lon': 73.7395},
            'talegaon': {'lat': 18.7351, 'lon': 73.6787},
            'lonavala': {'lat': 18.7537, 'lon': 73.4068},
            'nigdi': {'lat': 18.6611, 'lon': 73.7596},
            'ravet': {'lat': 18.6459, 'lon': 73.7386},
            'wagholi': {'lat': 18.5434, 'lon': 73.9632},
            'mundhwa': {'lat': 18.5367, 'lon': 73.9185},
            'fursungi': {'lat': 18.5126, 'lon': 73.9737},
            'salunke vihar': {'lat': 18.4861, 'lon': 73.8900},
            'dhanori': {'lat': 18.6014, 'lon': 73.8694},
            'vishrantwadi': {'lat': 18.5756, 'lon': 73.8518},
            'nanded': {'lat': 18.4564, 'lon': 73.8102},
            'dhankawadi': {'lat': 18.4687, 'lon': 73.8429},
            'parvati': {'lat': 18.4927, 'lon': 73.8524},
            
            # Shopping areas with accurate locations
            'phoenix mall': {'lat': 18.5593, 'lon': 73.7731},
            'westend mall': {'lat': 18.5654, 'lon': 73.7778},
            'seasons mall': {'lat': 18.5142, 'lon': 73.9285},
            'city one mall': {'lat': 18.5845, 'lon': 73.7354},
            'inorbit mall': {'lat': 18.5089, 'lon': 73.9248},
            'kumar pacific mall': {'lat': 18.5741, 'lon': 73.7685},
            
            # IT parks with precise coordinates
            'rajiv gandhi infotech park': {'lat': 18.5913, 'lon': 73.7389},
            'cybercity': {'lat': 18.5913, 'lon': 73.7389},
            'eov tech park': {'lat': 18.5089, 'lon': 73.9248},
            'cybercity magarpatta': {'lat': 18.5142, 'lon': 73.9285},
            'world trade center': {'lat': 18.5074, 'lon': 73.8077},
            
            # Transport hubs with accurate positions
            'pune airport': {'lat': 18.5821, 'lon': 73.9197},
            'swargate bus stand': {'lat': 18.5004949, 'lon': 73.8529037},
            'pune junction': {'lat': 18.5287, 'lon': 73.8742}
        }
        
        # Normalize address for matching
        address_lower = address.lower().strip()
        
        # Direct match
        if address_lower in known_locations:
            loc = known_locations[address_lower]
            return {
                'lat': loc['lat'],
                'lon': loc['lon'],
                'display_name': address,
                'confidence': 0.9
            }
            
        # Try fuzzy matching for partial addresses
        matched_location = self._fuzzy_match_location(address_lower, known_locations)
        if matched_location:
            coords = known_locations[matched_location]
            return {
                'lat': coords['lat'],
                'lon': coords['lon'],
                'display_name': f"{matched_location.title()}, Pune, India",
                'confidence': 0.8
            }
            
        return None
    
    def _fuzzy_match_location(self, address: str, locations: dict) -> Optional[str]:
        """Fuzzy match address to known locations"""
        address_lower = address.lower().strip()
        
        # Direct match
        if address_lower in locations:
            return address_lower
            
        # Partial match - check if any location name is in the address
        for location in locations.keys():
            if location in address_lower or address_lower in location:
                return location
                
        # Check for common variations and abbreviations
        location_variations = {
            'baner': ['banér', 'baner road', 'baaner'],
            'balewadi': ['bale wadi', 'balé wadi', 'balewadi high street'],
            'kothrud': ['kothe rud', 'kotharud', 'kothrud depot'],
            'shivajinagar': ['shivaji nagar', 'shivají nagar'],
            'koregaon park': ['koregaon', 'kp', 'koregoan park'],
            'viman nagar': ['viman', 'viman nagar airport road'],
            'kalyani nagar': ['kalyani', 'kalayani nagar'],
            'sinhagad road': ['sinhagad', 'sinhgad road', 'sinhagad rd'],
            'hinjewadi': ['hinjawadi', 'hinjwadi', 'hinjewadi phase 1', 'hinjewadi phase 2'],
            'magarpatta': ['magarpatta city', 'magarpatta cybercity'],
            'hadapsar': ['hadapsar depot', 'hadapsar circle'],
            'wakad': ['wakad circle', 'wakad chowk'],
            'pimpri': ['pimpri chinchwad', 'pcmc'],
            'chinchwad': ['chinchwad station'],
            'pune station': ['station', 'railway station', 'pune railway station'],
            'pune airport': ['airport', 'lohegaon airport'],
            'salunke vihar': ['salunkhe vihar', 'salunkhe']
        }
        
        for main_location, variations in location_variations.items():
            if main_location in address_lower:
                return main_location
            for variation in variations:
                if variation in address_lower:
                    return main_location
                    
        return None
    
    def _calculate_confidence(self, result: Dict, original_address: str) -> float:
        """Calculate confidence score for geocoding result"""
        try:
            display_name = result.get('display_name', '').lower()
            original_lower = original_address.lower()
            
            # Check if Pune is in the result
            if 'pune' in display_name:
                confidence = 0.8
            else:
                confidence = 0.5
                
            # Check if original address components are in result
            address_words = original_lower.split()
            matched_words = sum(1 for word in address_words if word in display_name)
            
            if address_words:
                word_match_ratio = matched_words / len(address_words)
                confidence += word_match_ratio * 0.2
            
            return min(confidence, 1.0)
            
        except:
            return 0.5
    
    def batch_geocode(self, addresses: List[str]) -> List[Dict]:
        """Geocode multiple addresses"""
        results = []
        for address in addresses:
            result = self.geocode_address(address)
            results.append({
                'address': address,
                'coordinates': result,
                'success': result is not None
            })
            time.sleep(0.5)  # Rate limiting
        return results
    
    def reverse_geocode(self, lat: float, lon: float) -> Optional[str]:
        """Convert coordinates back to address"""
        try:
            params = {
                'lat': lat,
                'lon': lon,
                'format': 'json',
                'addressdetails': 1
            }
            
            headers = {
                'User-Agent': 'RouteOptimizationApp/1.0'
            }
            
            response = requests.get(
                "https://nominatim.openstreetmap.org/reverse",
                params=params,
                headers=headers,
                timeout=10
            )
            
            if response.status_code == 200:
                data = response.json()
                return data.get('display_name', f"{lat}, {lon}")
                
        except Exception as e:
            print(f"Reverse geocoding error: {e}")
            
        return f"{lat}, {lon}"