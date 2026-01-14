import requests
import time
from typing import List, Dict, Optional, Tuple
from dataclasses import dataclass
import json
import re
from difflib import SequenceMatcher
import statistics
import asyncio
import aiohttp

@dataclass
class GeocodeResult:
    latitude: float
    longitude: float
    address: str
    confidence: float
    source: str

class AdvancedGeocodeService:
    def __init__(self):
        """Initialize free geocoding service with multiple providers"""
        self.services = {
            'nominatim': {
                'url': 'https://nominatim.openstreetmap.org/search',
                'rate_limit': 1.0,  # seconds between requests
                'last_request': 0
            },
            'locationiq': {
                'url': 'https://us1.locationiq.com/v1/search.php',
                'rate_limit': 1.0,
                'last_request': 0
            }
        }
        
        # Comprehensive Pune location database
        self.pune_locations = {
            # Major Areas
            'baner': (18.5592, 73.7797),
            'balewadi': (18.5717, 73.7562),
            'katraj': (18.4487, 73.8516),
            'kothrud': (18.5033, 73.8077),
            'karve nagar': (18.4928, 73.8201),
            'warje': (18.4833, 73.8010),
            'wakad': (18.5974, 73.7582),
            'hinjewadi': (18.5907, 73.7388),
            'aundh': (18.5593, 73.8078),
            'pune camp': (18.5157, 73.8907),
            'koregaon park': (18.5362, 73.8958),
            'viman nagar': (18.5675, 73.9144),
            'hadapsar': (18.5089, 73.9260),
            'magarpatta': (18.5195, 73.9240),
            'kharadi': (18.5515, 73.9474),
            'wagholi': (18.5468, 73.9698),
            'sus': (18.5638, 73.7443),
            'pashan': (18.5395, 73.7801),
            'bavdhan': (18.5208, 73.7693),
            'shivaji nagar': (18.5304, 73.8567),
            'deccan': (18.5166, 73.8441),
            'fc road': (18.5223, 73.8383),
            'jm road': (18.5274, 73.8437),
            'law college road': (18.5078, 73.8077),
            'tilak road': (18.5021, 73.8567),
            'market yard': (18.4986, 73.8567),
            'sinhgad road': (18.4421, 73.8117),
            'kondhawe dhawade': (18.4421, 73.7751),
            'pisoli': (18.4421, 73.8751),
            'undri': (18.4695, 73.8744),
            'kondhwa': (18.4695, 73.8879),
            'dhankawadi': (18.4639, 73.8524),
            'bibwewadi': (18.4780, 73.8661),
            'fursungi': (18.5068, 73.9698),
            'lohegaon': (18.5827, 73.9197),
            'mundwa': (18.4947, 73.7693),
            'pimple saudagar': (18.6021, 73.8067),
            'pimple nilakh': (18.5948, 73.7890),
            'chinchwad': (18.6298, 73.7997),
            'akurdi': (18.6461, 73.7676),
            'nigdi': (18.6587, 73.7677),
            'bhosari': (18.6298, 73.8436),
            'chakan': (18.7606, 73.8636),
            'talegaon': (18.7351, 73.6762),
            'lonavala': (18.7537, 73.4068),
            'pune station': (18.5314, 73.8748),
            'shivajinagar': (18.5304, 73.8567),
            'yerawada': (18.5593, 73.8881),
            'vishrantwadi': (18.5759, 73.8581),
            'kalyani nagar': (18.5395, 73.9065),
            'mundhwa': (18.5395, 73.9365),
            'ghorpadi': (18.5395, 73.9565),
            'salunkhe vihar': (18.5068, 73.9365),
            'wanowrie': (18.4947, 73.8744),
            'fatima nagar': (18.4947, 73.8944),
            'sahakarnagar': (18.5477, 73.8257),
            'khadki': (18.5627, 73.8207),
            'pune university': (18.5495, 73.8278),
            'ncl': (18.5477, 73.8024),
            'range hills': (18.5279, 73.8278),
            'model colony': (18.5279, 73.8478),
            'boat club road': (18.5166, 73.8641),
            'bund garden': (18.5279, 73.8778),
            'sangam bridge': (18.5314, 73.8748),
            'swargate': (18.4990, 73.8554),
            'sarasbaug': (18.4990, 73.8354),
            'parvati': (18.4881, 73.8554),
            'gultekdi': (18.4881, 73.8754),
            'salisbury park': (18.4881, 73.8954),
            'dapodi': (18.6021, 73.8267),
            'kasarwadi': (18.6298, 73.8197),
            'phugewadi': (18.6298, 73.7997),
            'dehu road': (18.7190, 73.7762),
            'alandi': (18.6776, 73.8936),
            'charholi': (18.6776, 73.8736),
            'dighi': (18.6198, 73.8867),
            'thergaon': (18.6198, 73.8467),
            'ravet': (18.6198, 73.8067),
            'tathawade': (18.6198, 73.7867),
            'maan': (18.6198, 73.7667),
            'pirangut': (18.4421, 73.7351),
            'vadgaon khurd': (18.4421, 73.7551),
            'vadgaon budruk': (18.4695, 73.7744),
            'nanded': (18.4068, 73.8636),
            'sinhgad': (18.3668, 73.7536),
            # Shopping areas
            'phoenix mall': (18.5593, 73.9144),
            'westend mall': (18.5395, 73.7801),
            'amanora mall': (18.5195, 73.9240),
            'seasons mall': (18.5195, 73.9440),
            'inorbit mall': (18.5593, 73.9344),
            'city pride': (18.5304, 73.8367),
            'sgm mall': (18.5033, 73.8277),
            # Hospitals
            'ruby hall clinic': (18.5166, 73.8541),
            'km hospital': (18.5304, 73.8367),
            'bharati hospital': (18.5395, 73.8065),
            'deenanath mangeshkar hospital': (18.4947, 73.8244),
            'noble hospital': (18.4780, 73.8861),
            'sahyadri hospital': (18.5395, 73.8065),
            'jupiter hospital': (18.5195, 73.9240),
            'columbia asia': (18.5515, 73.9474),
            # IT Parks
            'rajiv gandhi infotech park': (18.5515, 73.9474),
            'hinjewadi it park': (18.5907, 73.7388),
            'magarpatta cybercity': (18.5195, 73.9240),
            'eol': (18.5195, 73.9440),
            'world trade center': (18.5033, 73.8277),
            'igate': (18.5515, 73.9474),
            'persistent': (18.5515, 73.9474),
            'infosys pune': (18.5515, 73.9474),
            'tcs pune': (18.5515, 73.9474),
            'wipro pune': (18.5515, 73.9474),
            'tech mahindra': (18.5515, 73.9474),
            # Colleges
            'mit college': (18.5593, 73.9144),
            'vit pune': (18.4947, 73.8244),
            'coep': (18.5304, 73.8567),
            'fergusson college': (18.5304, 73.8367),
            'symbiosis': (18.4695, 73.8744),
            'sinhgad college': (18.4421, 73.8117),
            'bharati vidyapeeth': (18.4947, 73.8244),
            'modern college': (18.5304, 73.8367),
            # Metro Stations
            'shivajinagar metro': (18.5304, 73.8567),
            'civil court metro': (18.5166, 73.8541),
            'budhwar peth metro': (18.5078, 73.8567),
            'mandai metro': (18.5021, 73.8567),
            'swargate metro': (18.4990, 73.8554),
            'deccan metro': (18.5166, 73.8441),
            'garware college metro': (18.5033, 73.8277),
            'nal stop metro': (18.5495, 73.8278),
            'university metro': (18.5495, 73.8278),
            'ramwadi metro': (18.5627, 73.8207),
            'dapodi metro': (18.6021, 73.8267),
            'bopodi metro': (18.6021, 73.8467),
            'khadki metro': (18.5627, 73.8207),
            'range hills metro': (18.5279, 73.8278),
            'phugewadi metro': (18.6298, 73.7997),
            'dapodi bridge metro': (18.6021, 73.8367),
        }
        
        # Common Pune address patterns
        self.address_patterns = [
            r'(\w+)\s+(nagar|colony|society|complex|apartment|residency|heights|towers|park|garden)',
            r'(\w+)\s+(road|rd|street|st|lane|marg)',
            r'(\w+)\s+(chowk|square|circle|junction)',
            r'(\w+)\s+(mall|hospital|college|school|market)',
        ]

        # Pune bias suffix used to make user-typed localities resolve reliably
        self.pune_suffix = "Pune, Maharashtra, India"
        
    def geocode_address(self, address: str, city: str = "Pune", country: str = "India") -> Optional[Dict]:
        """Main geocoding function using multiple services with consensus"""
        try:
            # Clean and prepare address
            cleaned_address = self._clean_address(address)
            
            # Try known locations first
            known_result = self._check_known_locations(cleaned_address)
            if known_result:
                normalized = self.normalize_address(address)
                return self._to_public_result(
                    latitude=known_result[0],
                    longitude=known_result[1],
                    address=f"{normalized}",
                    confidence=0.95,
                    source="Known Pune Locations",
                    input_address=address,
                    normalized_address=normalized,
                )
            
            # Use multiple geocoding services
            results = []
            
            # Nominatim
            for query in self._build_query_variants(address, cleaned_address, city, country):
                nom_result = self._geocode_nominatim(query)
                if nom_result:
                    results.append(nom_result)
                    # If we found a very high confidence result, stop early to reduce rate-limit hits
                    if nom_result.confidence >= 0.9:
                        break
            
            # Additional free services can be added here
            
            if not results:
                return None
            
            # If we have results, validate and return the best one
            best_result = self._select_best_result(results, cleaned_address)
            if best_result:
                normalized = self.normalize_address(address)
                return self._to_public_result(
                    latitude=best_result['latitude'],
                    longitude=best_result['longitude'],
                    address=best_result['address'],
                    confidence=best_result['confidence'],
                    source=best_result.get('source', 'Nominatim'),
                    input_address=address,
                    normalized_address=normalized,
                )
            return None
            
        except Exception as e:
            print(f"Geocoding error: {e}")
            return None
    
    def _clean_address(self, address: str) -> str:
        """Clean and standardize address format"""
        # Convert to lowercase
        cleaned = address.lower()
        
        # Remove extra spaces
        cleaned = re.sub(r'\s+', ' ', cleaned).strip()
        
        # Standardize common abbreviations
        replacements = {
            'rd': 'road',
            'st': 'street',
            'apt': 'apartment',
            'soc': 'society',
            'nr': 'near',
            'opp': 'opposite',
            'pune pune': 'pune',
            'maharashtra india': 'pune maharashtra india'
        }
        
        for old, new in replacements.items():
            cleaned = cleaned.replace(old, new)
        
        return cleaned

    def normalize_address(self, address: str) -> str:
        """Normalize an address for Pune-focused geocoding.

        Goal: user can type 'Baner' and we reliably query 'Baner, Pune, Maharashtra, India'.
        """
        raw = (address or "").strip()
        raw = re.sub(r"\s+", " ", raw)
        lowered = raw.lower()

        # If user already provided full context, don't duplicate
        has_india = "india" in lowered
        has_maharashtra = "maharashtra" in lowered
        has_pune = "pune" in lowered

        if has_pune and has_maharashtra and has_india:
            return raw
        if has_pune and (has_maharashtra or has_india):
            # Often user types "Baner, Pune" — append missing parts.
            missing = []
            if not has_maharashtra:
                missing.append("Maharashtra")
            if not has_india:
                missing.append("India")
            return f"{raw}, {', '.join(missing)}" if missing else raw
        if has_pune:
            return f"{raw}, Maharashtra, India"
        return f"{raw}, {self.pune_suffix}"

    def _build_query_variants(self, original_address: str, cleaned_address: str, city: str, country: str) -> List[str]:
        """Build increasingly permissive query variants for Nominatim."""
        variants = []

        # 1) Normalized query with Pune bias (best default)
        variants.append(self.normalize_address(original_address))

        # 2) Cleaned address + explicit Pune suffix (handles weird punctuation/spacing)
        variants.append(f"{cleaned_address}, {self.pune_suffix}")

        # 3) Legacy format (city/country) for backward compatibility
        variants.append(f"{cleaned_address}, {city}, {country}")

        # 4) If user typed 'Baner Pune' without comma, try inserting comma
        if " pune" in cleaned_address and "," not in cleaned_address:
            variants.append(cleaned_address.replace(" pune", ", pune") + ", maharashtra, india")

        # De-dupe while keeping order
        out = []
        seen = set()
        for v in variants:
            v = re.sub(r"\s+", " ", (v or "").strip())
            if v and v not in seen:
                out.append(v)
                seen.add(v)
        return out
    
    def _check_known_locations(self, address: str) -> Optional[Tuple[float, float]]:
        """Check if address matches known Pune locations"""
        address_lower = address.lower()
        
        # Direct match
        if address_lower in self.pune_locations:
            return self.pune_locations[address_lower]
        
        # Fuzzy matching
        best_match = None
        best_score = 0.6  # Minimum similarity threshold
        
        for location, coords in self.pune_locations.items():
            # Check if location name is in address
            if location in address_lower:
                score = len(location) / len(address_lower)  # Preference for longer matches
                if score > best_score:
                    best_score = score
                    best_match = coords
            
            # Fuzzy string matching
            similarity = SequenceMatcher(None, address_lower, location).ratio()
            if similarity > best_score:
                best_score = similarity
                best_match = coords
        
        return best_match
    
    def _geocode_nominatim(self, query: str) -> Optional[GeocodeResult]:
        """Geocode using OpenStreetMap Nominatim"""
        try:
            # Rate limiting
            current_time = time.time()
            time_since_last = current_time - self.services['nominatim']['last_request']
            if time_since_last < self.services['nominatim']['rate_limit']:
                time.sleep(self.services['nominatim']['rate_limit'] - time_since_last)
            
            params = {
                'q': query,
                'format': 'json',
                'limit': 1,
                'countrycodes': 'IN',
                'addressdetails': 1
            }
            
            headers = {
                'User-Agent': 'RouteOptimization/1.0'
            }
            
            response = requests.get(
                self.services['nominatim']['url'],
                params=params,
                headers=headers,
                timeout=10
            )
            
            self.services['nominatim']['last_request'] = time.time()
            
            if response.status_code == 200:
                data = response.json()
                if data:
                    result = data[0]
                    lat = float(result['lat'])
                    lon = float(result['lon'])
                    
                    # Validate coordinates are in Pune area
                    if self._is_pune_coordinates(lat, lon):
                        confidence = self._calculate_confidence(result, query)
                        return GeocodeResult(
                            latitude=lat,
                            longitude=lon,
                            address=result.get('display_name', query),
                            confidence=confidence,
                            source='Nominatim'
                        )
            
            return None
            
        except Exception as e:
            print(f"Nominatim geocoding error: {e}")
            return None
    
    def _is_pune_coordinates(self, lat: float, lon: float) -> bool:
        """Check if coordinates are within Pune metropolitan area"""
        # Pune bounding box (approximate)
        pune_bounds = {
            'north': 18.8,
            'south': 18.3,
            'east': 74.1,
            'west': 73.6
        }
        
        return (pune_bounds['south'] <= lat <= pune_bounds['north'] and
                pune_bounds['west'] <= lon <= pune_bounds['east'])
    
    def _calculate_confidence(self, result: Dict, original_address: str) -> float:
        """Calculate confidence score for geocoding result"""
        confidence = 0.5  # Base confidence
        
        # Check if it's in Pune
        display_name = result.get('display_name', '').lower()
        if 'pune' in display_name:
            confidence += 0.2
        
        # Check address similarity
        similarity = SequenceMatcher(None, 
                                   original_address.lower(), 
                                   display_name).ratio()
        confidence += similarity * 0.3
        
        # Check if it has detailed address components
        if result.get('address'):
            confidence += 0.1
        
        return min(confidence, 1.0)
    
    def _select_best_result(self, results: List[GeocodeResult], address: str) -> Optional[Dict]:
        """Select the best result from multiple geocoding services"""
        if not results:
            return None
        
        if len(results) == 1:
            result = results[0]
            return {
                'latitude': result.latitude,
                'longitude': result.longitude,
                'address': result.address,
                'confidence': result.confidence,
                'source': result.source
            }
        
        # If multiple results, use consensus or pick highest confidence
        best_result = max(results, key=lambda x: x.confidence)
        
        return {
            'latitude': best_result.latitude,
            'longitude': best_result.longitude,
            'address': best_result.address,
            'confidence': best_result.confidence,
            'source': best_result.source
        }
    
    def batch_geocode(self, addresses: List[str]) -> List[Dict]:
        """Geocode multiple addresses with rate limiting"""
        results = []
        
        for i, address in enumerate(addresses):
            print(f"Geocoding {i+1}/{len(addresses)}: {address}")
            result = self.geocode_address(address)
            if result:
                results.append(result)
            else:
                # IMPORTANT: do not fabricate coordinates; return an explicit failure so VRP can be blocked.
                results.append({
                    'success': False,
                    'input_address': address,
                    'normalized_address': self.normalize_address(address),
                    'error': 'Could not geocode address',
                    'suggestions': self.suggest_addresses(address, limit=5),
                })
            
            # Rate limiting between requests
            if i < len(addresses) - 1:
                time.sleep(1.5)
        
        return results

    def _to_public_result(
        self,
        *,
        latitude: float,
        longitude: float,
        address: str,
        confidence: float,
        source: str,
        input_address: str,
        normalized_address: str,
    ) -> Dict:
        """Standardize the response shape so the frontend doesn't have to guess keys."""
        return {
            'success': True,
            'input_address': input_address,
            'normalized_address': normalized_address,
            'latitude': float(latitude),
            'longitude': float(longitude),
            'address': address,
            'confidence': float(confidence),
            'source': source,
        }
    
    def reverse_geocode(self, latitude: float, longitude: float) -> Optional[Dict]:
        """Convert coordinates to address"""
        try:
            # Rate limiting
            current_time = time.time()
            time_since_last = current_time - self.services['nominatim']['last_request']
            if time_since_last < self.services['nominatim']['rate_limit']:
                time.sleep(self.services['nominatim']['rate_limit'] - time_since_last)
            
            url = "https://nominatim.openstreetmap.org/reverse"
            params = {
                'lat': latitude,
                'lon': longitude,
                'format': 'json',
                'addressdetails': 1
            }
            
            headers = {
                'User-Agent': 'RouteOptimization/1.0'
            }
            
            response = requests.get(url, params=params, headers=headers, timeout=10)
            self.services['nominatim']['last_request'] = time.time()
            
            if response.status_code == 200:
                data = response.json()
                return {
                    'address': data.get('display_name', ''),
                    'latitude': latitude,
                    'longitude': longitude,
                    'confidence': 0.8,
                    'source': 'Nominatim Reverse'
                }
            
            return None
            
        except Exception as e:
            print(f"Reverse geocoding error: {e}")
            return None
    
    def validate_coordinates(self, latitude: float, longitude: float) -> bool:
        """Validate if coordinates are reasonable for Pune"""
        return self._is_pune_coordinates(latitude, longitude)
    
    def suggest_addresses(self, partial_address: str, limit: int = 5) -> List[str]:
        """Suggest complete addresses based on partial input"""
        suggestions = []
        partial_lower = partial_address.lower()
        
        # Search in known locations
        for location in self.pune_locations.keys():
            if partial_lower in location or location.startswith(partial_lower):
                suggestions.append(location.title())
                if len(suggestions) >= limit:
                    break
        
        return suggestions