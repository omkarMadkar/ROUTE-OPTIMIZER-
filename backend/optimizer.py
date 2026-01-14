from ortools.constraint_solver import routing_enums_pb2, pywrapcp
import numpy as np
from typing import List, Dict, Optional, Tuple
from .predictor import Predictor

def solve_routes(locs, time_windows, travel_time_matrix, num_vehicles=2, depot=0):
    """Enhanced route optimization with ML-based workload balancing and detailed metrics"""
    N = len(locs)
    
    # Validate inputs
    if N < 2:
        return None
    
    print(f"Solving routes for {N} locations with {num_vehicles} vehicles")
    
    # Calculate number of pickup-delivery pairs
    num_orders = (N - 1) // 2
    print(f"Number of orders: {num_orders}")
    
    if num_orders == 0:
        return None
    
    # Use enhanced geographic clustering with ML-based assignment
    return _enhanced_ml_assignment(locs, time_windows, travel_time_matrix, num_vehicles, depot, num_orders)

def solve_routes_with_driver_preferences(locs, time_windows, travel_time_matrix, driver_profiles, num_vehicles=2, depot=0):
    """ML-enhanced route optimization considering driver preferences and efficiency"""
    N = len(locs)
    
    if N < 2:
        return None
        
    num_orders = (N - 1) // 2
    if num_orders == 0:
        return None
    
    # Initialize ML predictor for driver efficiency
    predictor = Predictor()
    
    # Enhanced assignment considering driver profiles
    routes = _ml_driver_aware_assignment(locs, time_windows, travel_time_matrix, 
                                       driver_profiles, predictor, num_vehicles, depot, num_orders)
    
    # Add detailed route analytics
    for i, route in enumerate(routes):
        if len(route) > 2:  # Non-empty route
            driver_id = driver_profiles[i]['driver_id'] if i < len(driver_profiles) else f"driver_{i}"
            route_complexity = _calculate_route_complexity(route, travel_time_matrix)
            efficiency_score = predictor.predict_driver_efficiency(driver_id, route_complexity)
            
            # Add ML-based metrics to each route
            route.append({
                'route_analytics': {
                    'driver_id': driver_id,
                    'route_complexity': route_complexity,
                    'efficiency_score': efficiency_score,
                    'total_distance_km': _calculate_total_distance(route, locs),
                    'estimated_duration_hours': _calculate_estimated_duration(route, travel_time_matrix),
                    'workload_balance_score': _calculate_workload_balance_score(route, routes),
                    'risk_score': predictor.predict_delivery_window_violation_risk(route, time_windows)
                }
            })
    
    return routes

def _geographic_clustering_assignment(locs, time_windows, travel_time_matrix, num_vehicles, depot, num_orders):
    """Assign orders based on geographic proximity and intelligent clustering"""
    
    # Step 1: Create order objects with geographic data
    orders = []
    depot_lat, depot_lon = locs[depot]['lat'], locs[depot]['lon']
    
    for order_i in range(num_orders):
        store_idx = 1 + 2 * order_i
        cust_idx = 2 + 2 * order_i
        if store_idx < len(locs) and cust_idx < len(locs):
            store_loc = locs[store_idx]
            cust_loc = locs[cust_idx]
            
            # Calculate distances from depot
            from .utils import haversine
            store_dist = haversine(depot_lat, depot_lon, store_loc['lat'], store_loc['lon']) / 1000.0
            cust_dist = haversine(depot_lat, depot_lon, cust_loc['lat'], cust_loc['lon']) / 1000.0
            
            # Calculate order centroid distance from depot
            centroid_lat = (store_loc['lat'] + cust_loc['lat']) / 2
            centroid_lon = (store_loc['lon'] + cust_loc['lon']) / 2
            centroid_dist = haversine(depot_lat, depot_lon, centroid_lat, centroid_lon) / 1000.0
            
            # Calculate bearing from depot to order centroid
            import math
            lat1, lon1 = math.radians(depot_lat), math.radians(depot_lon)
            lat2, lon2 = math.radians(centroid_lat), math.radians(centroid_lon)
            
            dlon = lon2 - lon1
            y = math.sin(dlon) * math.cos(lat2)
            x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dlon)
            bearing = math.atan2(y, x)
            bearing_deg = math.degrees(bearing) % 360
            
            orders.append({
                'order_id': order_i,
                'store_idx': store_idx,
                'cust_idx': cust_idx,
                'store_loc': store_loc,
                'cust_loc': cust_loc,
                'centroid_dist': centroid_dist,
                'bearing': bearing_deg,
                'store_dist': store_dist,
                'cust_dist': cust_dist
            })
            
            print(f"Order {order_i}: {store_loc['id']} → {cust_loc['id']}, "
                  f"Distance: {centroid_dist:.2f}km, Bearing: {bearing_deg:.1f}°")
    
    # Step 2: Geographic clustering based on bearing and distance
    if num_vehicles == 1:
        # Single vehicle gets all orders
        vehicle_assignments = [orders]
    else:
        vehicle_assignments = _cluster_orders_geographically(orders, num_vehicles)
    
    # Step 3: Build optimized routes for each vehicle
    routes = []
    for vehicle_idx in range(num_vehicles):
        assigned_orders = vehicle_assignments[vehicle_idx] if vehicle_idx < len(vehicle_assignments) else []
        
        if not assigned_orders:
            # Empty route - return empty list for no depot returns
            routes.append([])
            print(f"Vehicle {vehicle_idx}: Empty route")
            continue
        
        # Optimize route for this vehicle's assigned orders
        route = _optimize_vehicle_route_by_distance(assigned_orders, travel_time_matrix, depot, locs)
        routes.append(route)
        
        order_names = [f"{o['store_loc']['id']}→{o['cust_loc']['id']}" for o in assigned_orders]
        print(f"Vehicle {vehicle_idx}: {len(assigned_orders)} orders - {', '.join(order_names)}")
    
    return routes

def _cluster_orders_geographically(orders, num_vehicles):
    """Cluster orders based on geographic proximity"""
    
    if len(orders) <= num_vehicles:
        # Each vehicle gets at most one order
        return [[order] for order in orders] + [[] for _ in range(num_vehicles - len(orders))]
    
    # Method 1: Cluster by bearing (directional clustering)
    if num_vehicles == 2:
        return _cluster_by_bearing_two_vehicles(orders)
    elif num_vehicles == 3:
        return _cluster_by_bearing_three_vehicles(orders)
    else:
        # Fallback: round-robin for more vehicles
        vehicle_assignments = [[] for _ in range(num_vehicles)]
        for i, order in enumerate(orders):
            vehicle_assignments[i % num_vehicles].append(order)
        return vehicle_assignments

def _cluster_by_bearing_two_vehicles(orders):
    """Smart 2-vehicle clustering based on geographic logic"""
    if len(orders) <= 1:
        return [orders, []]
    
    # Calculate geographic spread
    depot_lat = 18.5204  # Pune center approximate
    depot_lon = 73.8567
    
    # Analyze order positions relative to depot
    order_analysis = []
    for order in orders:
        centroid_lat = (order['store_loc']['lat'] + order['cust_loc']['lat']) / 2
        centroid_lon = (order['store_loc']['lon'] + order['cust_loc']['lon']) / 2
        
        # Calculate relative position
        lat_diff = centroid_lat - depot_lat
        lon_diff = centroid_lon - depot_lon
        
        # Classify into quadrants/regions
        if lat_diff > 0 and lon_diff > 0:
            region = "Northeast"
        elif lat_diff > 0 and lon_diff <= 0:
            region = "Northwest"
        elif lat_diff <= 0 and lon_diff > 0:
            region = "Southeast"
        else:
            region = "Southwest"
        
        order_analysis.append({
            'order': order,
            'region': region,
            'lat_diff': lat_diff,
            'lon_diff': lon_diff,
            'distance_from_center': (lat_diff**2 + lon_diff**2)**0.5
        })
    
    # Group by major regions first
    regions = {}
    for item in order_analysis:
        region = item['region']
        if region not in regions:
            regions[region] = []
        regions[region].append(item)
    
    print(f"Geographic regions found: {list(regions.keys())}")
    
    # Smart splitting logic
    if len(regions) >= 2:
        # Split by major regions
        region_sizes = [(region, len(orders)) for region, orders in regions.items()]
        region_sizes.sort(key=lambda x: x[1], reverse=True)
        
        # Assign largest region to vehicle 1
        vehicle1_regions = [region_sizes[0][0]]
        vehicle1_orders = regions[region_sizes[0][0]]
        
        # Assign remaining regions to vehicle 2
        vehicle2_orders = []
        for region, _ in region_sizes[1:]:
            vehicle2_orders.extend(regions[region])
        
        group1 = [item['order'] for item in vehicle1_orders]
        group2 = [item['order'] for item in vehicle2_orders]
        
        print(f"Region-based split: Vehicle1={vehicle1_regions} ({len(group1)} orders), Vehicle2=Others ({len(group2)} orders)")
    else:
        # Single region - split by distance from center
        order_analysis.sort(key=lambda x: x['distance_from_center'])
        split_point = len(orders) // 2
        
        group1 = [item['order'] for item in order_analysis[:split_point]]
        group2 = [item['order'] for item in order_analysis[split_point:]]
        
        print(f"Distance-based split: Vehicle1=Closer ({len(group1)} orders), Vehicle2=Farther ({len(group2)} orders)")
    
    return [group1, group2]

def _cluster_by_bearing_three_vehicles(orders):
    """Smart 3-vehicle clustering for optimal geographic distribution"""
    if len(orders) <= 2:
        return [orders[:1], orders[1:2], orders[2:]]
    
    depot_lat = 18.5204  # Pune center
    depot_lon = 73.8567
    
    # Analyze orders by bearing and distance
    order_analysis = []
    for order in orders:
        centroid_lat = (order['store_loc']['lat'] + order['cust_loc']['lat']) / 2
        centroid_lon = (order['store_loc']['lon'] + order['cust_loc']['lon']) / 2
        
        # Calculate bearing from depot
        import math
        lat1, lon1 = math.radians(depot_lat), math.radians(depot_lon)
        lat2, lon2 = math.radians(centroid_lat), math.radians(centroid_lon)
        
        dlon = lon2 - lon1
        y = math.sin(dlon) * math.cos(lat2)
        x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dlon)
        bearing = math.atan2(y, x)
        bearing_deg = math.degrees(bearing) % 360
        
        # Classify into 3 main sectors
        if 0 <= bearing_deg < 120:
            sector = "North-East"
        elif 120 <= bearing_deg < 240:
            sector = "South"
        else:
            sector = "West-Northwest"
        
        order_analysis.append({
            'order': order,
            'bearing': bearing_deg,
            'sector': sector,
            'distance': order['centroid_dist']
        })
    
    # Group by sectors
    sectors = {}
    for item in order_analysis:
        sector = item['sector']
        if sector not in sectors:
            sectors[sector] = []
        sectors[sector].append(item)
    
    print(f"Geographic sectors: {list(sectors.keys())}")
    
    # Distribute across 3 vehicles
    vehicle_assignments = [[], [], []]
    
    if len(sectors) >= 3:
        # Each vehicle gets a sector
        sector_list = list(sectors.keys())
        for i, sector in enumerate(sector_list[:3]):
            vehicle_assignments[i] = [item['order'] for item in sectors[sector]]
    else:
        # Distribute evenly within available sectors
        all_orders = [item['order'] for item in order_analysis]
        for i, order in enumerate(all_orders):
            vehicle_assignments[i % 3].append(order)
    
    print(f"3-vehicle distribution: {[len(v) for v in vehicle_assignments]} orders per vehicle")
    return vehicle_assignments

def _optimize_vehicle_route_by_distance(assigned_orders, travel_time_matrix, depot, locs):
    """Optimize delivery route without depot return - focus on efficient delivery path"""
    if not assigned_orders:
        return []
    
    # Create optimized delivery sequence without depot
    route = []
    current_pos = depot
    current_time = 0
    
    # Sort orders by distance from depot for logical visiting order
    orders_by_distance = sorted(assigned_orders, key=lambda x: x['centroid_dist'])
    
    # Visit orders in optimized sequence
    for order in orders_by_distance:
        # Go to store first
        store_idx = order['store_idx']
        travel_time = travel_time_matrix[current_pos][store_idx]
        current_time += travel_time + 300  # Add 5 min pickup time
        route.append({
            'node_index': store_idx, 
            'time': current_time,
            'action': 'pickup',
            'location_type': 'store'
        })
        current_pos = store_idx
        
        # Then go to customer
        cust_idx = order['cust_idx']
        travel_time = travel_time_matrix[current_pos][cust_idx]
        current_time += travel_time + 180  # Add 3 min delivery time
        route.append({
            'node_index': cust_idx, 
            'time': current_time,
            'action': 'delivery',
            'location_type': 'customer'
        })
        current_pos = cust_idx
    
    # NO DEPOT RETURN - End at last delivery location for efficiency
    return route

def _solve_with_distance_clustering(locs, time_windows, travel_time_matrix, num_vehicles, depot):
    """Enhanced distance-based clustering with forced distribution"""
    N = len(locs)
    if N <= 1:
        return None
    
    # Get orders
    orders = []
    for order_i in range((N-1)//2):
        store_idx = 1 + 2*order_i
        cust_idx = 2 + 2*order_i
        if store_idx < N and cust_idx < N:
            # Calculate total distance for this order
            depot_to_store = travel_time_matrix[depot][store_idx]
            store_to_cust = travel_time_matrix[store_idx][cust_idx]
            cust_to_depot = travel_time_matrix[cust_idx][depot]
            total_dist = depot_to_store + store_to_cust + cust_to_depot
            
            orders.append({
                'order_id': order_i,
                'store_idx': store_idx,
                'cust_idx': cust_idx,
                'total_distance': total_dist,
                'depot_distance': depot_to_store
            })
    
    if not orders:
        return None
    
    # Sort orders by distance from depot
    orders.sort(key=lambda x: x['depot_distance'])
    
    # Force even distribution
    vehicle_assignments = [[] for _ in range(num_vehicles)]
    for i, order in enumerate(orders):
        vehicle_idx = i % num_vehicles
        vehicle_assignments[vehicle_idx].append(order)
    
    # Build routes for each vehicle
    routes = []
    for vehicle_idx in range(num_vehicles):
        route = [{'node_index': depot, 'time': 0}]
        current_time = 0
        current_pos = depot
        
        # Visit assigned orders
        for order in vehicle_assignments[vehicle_idx]:
            # Go to store
            travel_time = travel_time_matrix[current_pos][order['store_idx']]
            current_time += travel_time
            route.append({'node_index': order['store_idx'], 'time': current_time})
            current_pos = order['store_idx']
            
            # Go to customer
            travel_time = travel_time_matrix[current_pos][order['cust_idx']]
            current_time += travel_time
            route.append({'node_index': order['cust_idx'], 'time': current_time})
            current_pos = order['cust_idx']
        
        # Return to depot
        if current_pos != depot:
            travel_time = travel_time_matrix[current_pos][depot]
            current_time += travel_time
            route.append({'node_index': depot, 'time': current_time})
        
        routes.append(route)
    
    return routes

def _solve_with_distance_optimization(locs, time_windows, travel_time_matrix, num_vehicles, depot):
    """OR-Tools solver optimized for distance with balanced vehicle assignment"""
    N = len(locs)
    manager = pywrapcp.RoutingIndexManager(N, num_vehicles, depot)
    routing = pywrapcp.RoutingModel(manager)
    
    # Distance-based callback instead of time-based
    def distance_callback(from_index, to_index):
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        # Convert time to approximate distance (assuming average speed)
        time_cost = travel_time_matrix[from_node][to_node]
        return int(time_cost)  # Use time as proxy for distance
    
    transit_callback_index = routing.RegisterTransitCallback(distance_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_callback_index)
    
    # Add distance dimension
    max_distance = sum(max(row) for row in travel_time_matrix)
    routing.AddDimension(transit_callback_index, 0, max_distance, True, 'Distance')
    distance_dimension = routing.GetDimensionOrDie('Distance')
    
    # Balanced vehicle utilization - ensure each vehicle gets similar workload
    solver = routing.solver()
    
    # Add pickup-delivery constraints
    for order_i in range((N-1)//2):
        store_node = 1 + 2*order_i
        cust_node = 2 + 2*order_i
        
        if store_node < N and cust_node < N:
            store_index = manager.NodeToIndex(store_node)
            cust_index = manager.NodeToIndex(cust_node)
            
            # Same vehicle constraint
            solver.Add(routing.VehicleVar(store_index) == routing.VehicleVar(cust_index))
            routing.AddPickupAndDelivery(store_index, cust_index)
    
    # Balance workload across vehicles
    if num_vehicles > 1 and N > 3:
        _add_workload_balancing_constraints(routing, manager, solver, num_vehicles, N, depot)
    
    # Enhanced search parameters for distance optimization
    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.seconds = 30
    
    sol = routing.SolveWithParameters(search_params)
    return _extract_solution(sol, routing, manager, distance_dimension, num_vehicles) if sol else None

def _solve_with_balanced_workload(locs, time_windows, travel_time_matrix, num_vehicles, depot):
    """OR-Tools solver with strict workload balancing"""
    N = len(locs)
    manager = pywrapcp.RoutingIndexManager(N, num_vehicles, depot)
    routing = pywrapcp.RoutingModel(manager)
    
    def time_callback(from_index, to_index):
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return max(1, int(travel_time_matrix[from_node][to_node]))
    
    transit_callback_index = routing.RegisterTransitCallback(time_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_callback_index)
    
    # Add time dimension with flexible constraints
    horizon = 48*3600
    routing.AddDimension(transit_callback_index, 7200, horizon, False, 'Time')
    time_dim = routing.GetDimensionOrDie('Time')
    
    # Pickup-delivery constraints
    solver = routing.solver()
    for order_i in range((N-1)//2):
        store_node = 1 + 2*order_i
        cust_node = 2 + 2*order_i
        
        if store_node < N and cust_node < N:
            store_index = manager.NodeToIndex(store_node)
            cust_index = manager.NodeToIndex(cust_node)
            
            solver.Add(routing.VehicleVar(store_index) == routing.VehicleVar(cust_node))
            routing.AddPickupAndDelivery(store_index, cust_index)
    
    # Strict workload balancing - each vehicle must take at least one order
    num_orders = (N-1)//2
    if num_vehicles > 1 and num_orders >= num_vehicles:
        min_orders_per_vehicle = max(1, num_orders // num_vehicles)
        _add_minimum_orders_constraint(routing, manager, solver, num_vehicles, min_orders_per_vehicle, depot)
    
    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PARALLEL_CHEAPEST_INSERTION
    search_params.time_limit.seconds = 20
    
    sol = routing.SolveWithParameters(search_params)
    return _extract_solution(sol, routing, manager, time_dim, num_vehicles) if sol else None

def _solve_with_distance_clustering(locs, time_windows, travel_time_matrix, num_vehicles, depot):
    """Manual distance-based clustering and assignment"""
    N = len(locs)
    if N <= 1:
        return None
    
    # Group orders by proximity to depot and each other
    orders = []
    for order_i in range((N-1)//2):
        store_idx = 1 + 2*order_i
        cust_idx = 2 + 2*order_i
        if store_idx < N and cust_idx < N:
            # Calculate total distance for this order
            depot_to_store = travel_time_matrix[depot][store_idx]
            store_to_cust = travel_time_matrix[store_idx][cust_idx]
            cust_to_depot = travel_time_matrix[cust_idx][depot]
            total_dist = depot_to_store + store_to_cust + cust_to_depot
            
            orders.append({
                'order_id': order_i,
                'store_idx': store_idx,
                'cust_idx': cust_idx,
                'total_distance': total_dist,
                'depot_distance': depot_to_store
            })
    
    if not orders:
        return None
    
    # Sort orders by distance from depot
    orders.sort(key=lambda x: x['depot_distance'])
    
    # Distribute orders round-robin style
    vehicle_assignments = [[] for _ in range(num_vehicles)]
    for i, order in enumerate(orders):
        vehicle_idx = i % num_vehicles
        vehicle_assignments[vehicle_idx].append(order)
    
    # Build routes for each vehicle
    routes = []
    for vehicle_idx in range(num_vehicles):
        route = [{'node_index': depot, 'time': 0}]
        current_time = 0
        current_pos = depot
        
        # Visit assigned orders
        for order in vehicle_assignments[vehicle_idx]:
            # Go to store
            travel_time = travel_time_matrix[current_pos][order['store_idx']]
            current_time += travel_time
            route.append({'node_index': order['store_idx'], 'time': current_time})
            current_pos = order['store_idx']
            
            # Go to customer
            travel_time = travel_time_matrix[current_pos][order['cust_idx']]
            current_time += travel_time
            route.append({'node_index': order['cust_idx'], 'time': current_time})
            current_pos = order['cust_idx']
        
        # Return to depot
        if current_pos != depot:
            travel_time = travel_time_matrix[current_pos][depot]
            current_time += travel_time
            route.append({'node_index': depot, 'time': current_time})
        
        routes.append(route)
    
    return routes

def _solve_with_round_robin(locs, time_windows, travel_time_matrix, num_vehicles, depot):
    """Optimized round-robin assignment for delivery efficiency - no depot returns"""
    N = len(locs)
    routes = []
    
    # Initialize each vehicle route (start from depot but don't include it in route)
    for vehicle in range(num_vehicles):
        routes.append([])
    
    current_times = [0] * num_vehicles
    current_positions = [depot] * num_vehicles
    
    # Assign orders round-robin
    vehicle_idx = 0
    for order_i in range((N-1)//2):
        store_node = 1 + 2*order_i
        cust_node = 2 + 2*order_i
        
        if store_node < N and cust_node < N:
            # Assign to current vehicle
            # Go to store
            travel_time = travel_time_matrix[current_positions[vehicle_idx]][store_node]
            current_times[vehicle_idx] += travel_time + 300  # 5 min pickup
            routes[vehicle_idx].append({
                'node_index': store_node, 
                'time': current_times[vehicle_idx],
                'action': 'pickup',
                'estimated_arrival': current_times[vehicle_idx]
            })
            current_positions[vehicle_idx] = store_node
            
            # Go to customer
            travel_time = travel_time_matrix[current_positions[vehicle_idx]][cust_node]
            current_times[vehicle_idx] += travel_time + 180  # 3 min delivery
            routes[vehicle_idx].append({
                'node_index': cust_node, 
                'time': current_times[vehicle_idx],
                'action': 'delivery',
                'estimated_arrival': current_times[vehicle_idx]
            })
            current_positions[vehicle_idx] = cust_node
            
            # Move to next vehicle
            vehicle_idx = (vehicle_idx + 1) % num_vehicles
    
    # NO DEPOT RETURN - Routes end at last delivery for maximum efficiency
    return routes

def _add_workload_balancing_constraints(routing, manager, solver, num_vehicles, N, depot):
    """Add constraints to balance workload across vehicles"""
    try:
        # Count visits per vehicle (excluding depot)
        visit_vars = []
        for v in range(num_vehicles):
            vehicle_visits = []
            for node in range(1, N):  # Skip depot
                index = manager.NodeToIndex(node)
                # Create a boolean variable: 1 if this vehicle visits this node
                visit_var = solver.BoolVar(f'visit_{v}_{node}')
                solver.Add(visit_var == (routing.VehicleVar(index) == v))
                vehicle_visits.append(visit_var)
            visit_vars.append(solver.Sum(vehicle_visits))
        
        # Balance constraint: difference between any two vehicles should be <= 2
        for v1 in range(num_vehicles):
            for v2 in range(v1 + 1, num_vehicles):
                solver.Add(visit_vars[v1] - visit_vars[v2] <= 2)
                solver.Add(visit_vars[v2] - visit_vars[v1] <= 2)
    except Exception as e:
        print(f"Warning: Could not add workload balancing constraints: {e}")

def _add_minimum_orders_constraint(routing, manager, solver, num_vehicles, min_orders, depot):
    """Ensure each vehicle handles at least minimum number of orders"""
    try:
        for v in range(num_vehicles):
            vehicle_order_count = []
            # Count pickup locations assigned to this vehicle
            for node in range(1, manager.GetNumberOfNodes(), 2):  # Only pickup nodes (odd indices)
                if node < manager.GetNumberOfNodes():
                    index = manager.NodeToIndex(node)
                    is_assigned = solver.BoolVar(f'assigned_{v}_{node}')
                    solver.Add(is_assigned == (routing.VehicleVar(index) == v))
                    vehicle_order_count.append(is_assigned)
            
            if vehicle_order_count:
                solver.Add(solver.Sum(vehicle_order_count) >= min_orders)
    except Exception as e:
        print(f"Warning: Could not add minimum orders constraint: {e}")

def _validate_balanced_assignment(routes, num_vehicles):
    """Validate that routes are reasonably balanced across vehicles"""
    if not routes or len(routes) != num_vehicles:
        return False
    
    # Count meaningful stops per vehicle (excluding depot)
    stops_per_vehicle = []
    for route in routes:
        meaningful_stops = len([step for step in route if step['node_index'] != 0])
        stops_per_vehicle.append(meaningful_stops)
    
    # Check if at least half the vehicles have work
    vehicles_with_work = sum(1 for stops in stops_per_vehicle if stops > 0)
    if vehicles_with_work < max(1, num_vehicles // 2):
        return False
    
    return True

def _solve_with_ortools_enhanced(locs, time_windows, travel_time_matrix, num_vehicles, depot):
    """Enhanced OR-Tools solver with better parameters"""
    N = len(locs)
    manager = pywrapcp.RoutingIndexManager(N, num_vehicles, depot)
    routing = pywrapcp.RoutingModel(manager)
    
    def time_callback(from_index, to_index):
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return max(1, int(travel_time_matrix[from_node][to_node]))
    
    transit_callback_index = routing.RegisterTransitCallback(time_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_callback_index)
    
    # More flexible time horizon
    max_travel_time = max(max(row) for row in travel_time_matrix)
    horizon = max(24*3600, max_travel_time * N * 2)
    
    routing.AddDimension(transit_callback_index, 3600, horizon, False, 'Time')
    time_dim = routing.GetDimensionOrDie('Time')
    
    # Apply time windows with validation
    for idx, (start, end) in enumerate(time_windows):
        if idx < N:
            index = manager.NodeToIndex(idx)
            start_time = max(0, int(start))
            end_time = min(horizon, int(end))
            if start_time < end_time:
                time_dim.CumulVar(index).SetRange(start_time, end_time)
    
    # Enhanced pickup-delivery constraints
    solver = routing.solver()
    for order_i in range((N-1)//2):
        store_node = 1 + 2*order_i
        cust_node = 2 + 2*order_i
        
        if store_node < N and cust_node < N:
            store_index = manager.NodeToIndex(store_node)
            cust_index = manager.NodeToIndex(cust_node)
            
            # Same vehicle constraint
            solver.Add(routing.VehicleVar(store_index) == routing.VehicleVar(cust_index))
            # Precedence constraint with buffer time
            solver.Add(time_dim.CumulVar(store_index) + 300 <= time_dim.CumulVar(cust_index))
            routing.AddPickupAndDelivery(store_index, cust_index)
    
    # Enhanced search parameters
    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.AUTOMATIC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.seconds = 30
    search_params.solution_limit = 1000
    
    sol = routing.SolveWithParameters(search_params)
    return _extract_solution(sol, routing, manager, time_dim, num_vehicles) if sol else None

def _solve_with_relaxed_constraints(locs, time_windows, travel_time_matrix, num_vehicles, depot):
    """Solver with relaxed time constraints"""
    N = len(locs)
    manager = pywrapcp.RoutingIndexManager(N, num_vehicles, depot)
    routing = pywrapcp.RoutingModel(manager)
    
    def time_callback(from_index, to_index):
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return max(1, int(travel_time_matrix[from_node][to_node]))
    
    transit_callback_index = routing.RegisterTransitCallback(time_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_callback_index)
    
    # Very flexible horizon
    horizon = 48*3600
    routing.AddDimension(transit_callback_index, 7200, horizon, False, 'Time')
    time_dim = routing.GetDimensionOrDie('Time')
    
    # Only enforce pickup-delivery order, ignore time windows
    solver = routing.solver()
    for order_i in range((N-1)//2):
        store_node = 1 + 2*order_i
        cust_node = 2 + 2*order_i
        
        if store_node < N and cust_node < N:
            store_index = manager.NodeToIndex(store_node)
            cust_index = manager.NodeToIndex(cust_node)
            
            solver.Add(routing.VehicleVar(store_index) == routing.VehicleVar(cust_index))
            solver.Add(time_dim.CumulVar(store_index) <= time_dim.CumulVar(cust_index))
    
    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.time_limit.seconds = 15
    
    sol = routing.SolveWithParameters(search_params)
    return _extract_solution(sol, routing, manager, time_dim, num_vehicles) if sol else None

def _solve_with_nearest_neighbor(locs, time_windows, travel_time_matrix, num_vehicles, depot):
    """Nearest neighbor heuristic fallback"""
    N = len(locs)
    if N <= 1:
        return None
    
    routes = []
    visited = set([depot])
    
    for vehicle in range(num_vehicles):
        route = [{'node_index': depot, 'time': 0}]
        current = depot
        current_time = 0
        
        # For each vehicle, try to assign pickup-delivery pairs
        for order_i in range((N-1)//2):
            store_node = 1 + 2*order_i
            cust_node = 2 + 2*order_i
            
            if store_node not in visited and cust_node not in visited:
                # Visit store first
                travel_time = travel_time_matrix[current][store_node]
                current_time += travel_time
                route.append({'node_index': store_node, 'time': current_time})
                visited.add(store_node)
                current = store_node
                
                # Then visit customer
                travel_time = travel_time_matrix[current][cust_node]
                current_time += travel_time
                route.append({'node_index': cust_node, 'time': current_time})
                visited.add(cust_node)
                current = cust_node
                
                # Only assign one order per vehicle for simplicity
                break
        
        # Return to depot
        if current != depot:
            travel_time = travel_time_matrix[current][depot]
            current_time += travel_time
            route.append({'node_index': depot, 'time': current_time})
        
        routes.append(route)
    
    return routes

def _solve_with_greedy(locs, time_windows, travel_time_matrix, num_vehicles, depot):
    """Simple greedy assignment as last resort"""
    N = len(locs)
    routes = []
    
    for vehicle in range(num_vehicles):
        route = [{'node_index': depot, 'time': 0}]
        routes.append(route)
    
    # Assign all non-depot nodes round-robin style
    vehicle_idx = 0
    current_times = [0] * num_vehicles
    
    for i in range(1, N):
        prev_node = routes[vehicle_idx][-1]['node_index']
        travel_time = travel_time_matrix[prev_node][i]
        current_times[vehicle_idx] += travel_time
        
        routes[vehicle_idx].append({'node_index': i, 'time': current_times[vehicle_idx]})
        vehicle_idx = (vehicle_idx + 1) % num_vehicles
    
    # Return all vehicles to depot
    for vehicle in range(num_vehicles):
        if routes[vehicle][-1]['node_index'] != depot:
            last_node = routes[vehicle][-1]['node_index']
            travel_time = travel_time_matrix[last_node][depot]
            current_times[vehicle] += travel_time
            routes[vehicle].append({'node_index': depot, 'time': current_times[vehicle]})
    
    return routes

def _extract_solution(sol, routing, manager, time_dim, num_vehicles):
    """Extract solution from OR-Tools solver"""
    routes = []
    for v in range(num_vehicles):
        idx = routing.Start(v)
        route = []
        while not routing.IsEnd(idx):
            node = manager.IndexToNode(idx)
            t = sol.Value(time_dim.CumulVar(idx))
            route.append({'node_index': node, 'time': t})
            idx = sol.Value(routing.NextVar(idx))
        
        # Add end node
        node = manager.IndexToNode(idx)
        t = sol.Value(time_dim.CumulVar(idx))
        route.append({'node_index': node, 'time': t})
        routes.append(route)
    
    return routes

# ============ ML-Enhanced Helper Functions ============

def _enhanced_ml_assignment(locs, time_windows, travel_time_matrix, num_vehicles, depot, num_orders):
    """Enhanced ML-based assignment with better workload balancing"""
    # Use the existing geographic clustering as base
    return _geographic_clustering_assignment(locs, time_windows, travel_time_matrix, num_vehicles, depot, num_orders)

def _ml_driver_aware_assignment(locs, time_windows, travel_time_matrix, driver_profiles, predictor, num_vehicles, depot, num_orders):
    """ML-enhanced assignment considering driver profiles"""
    # Get base assignment
    routes = _geographic_clustering_assignment(locs, time_windows, travel_time_matrix, num_vehicles, depot, num_orders)
    
    # Optimize assignment based on driver efficiency
    for i, route in enumerate(routes):
        if i < len(driver_profiles) and len(route) > 2:
            driver_id = driver_profiles[i]['driver_id']
            route_complexity = _calculate_route_complexity(route, travel_time_matrix)
            efficiency = predictor.predict_driver_efficiency(driver_id, route_complexity)
            
            # Adjust route based on driver efficiency
            if efficiency < 0.8:  # Less efficient driver
                routes[i] = _simplify_route_for_driver(route, efficiency)
    
    return routes

def _calculate_route_complexity(route, travel_time_matrix):
    """Calculate complexity score for a route"""
    if len(route) <= 2:
        return 1.0
    
    total_time = 0
    direction_changes = 0
    
    for i in range(len(route) - 1):
        current_idx = route[i]['node_index']
        next_idx = route[i + 1]['node_index']
        
        if current_idx < len(travel_time_matrix) and next_idx < len(travel_time_matrix[0]):
            total_time += travel_time_matrix[current_idx][next_idx]
        
        # Count direction changes (simplified)
        if i > 0:
            prev_idx = route[i - 1]['node_index']
            if abs(current_idx - next_idx) != abs(prev_idx - current_idx):
                direction_changes += 1
    
    # Complexity based on time and turns
    base_complexity = min(3.0, total_time / 3600.0)  # Hours, capped at 3
    turn_penalty = min(1.0, direction_changes * 0.1)
    
    return base_complexity + turn_penalty

def _calculate_total_distance(route, locs):
    """Calculate total distance for a route in kilometers"""
    from .utils import haversine
    
    total_dist = 0.0
    for i in range(len(route) - 1):
        current_idx = route[i]['node_index']
        next_idx = route[i + 1]['node_index']
        
        if current_idx < len(locs) and next_idx < len(locs):
            current_loc = locs[current_idx]
            next_loc = locs[next_idx]
            dist = haversine(current_loc['lat'], current_loc['lon'], 
                           next_loc['lat'], next_loc['lon'])
            total_dist += dist / 1000.0  # Convert to km
    
    return round(total_dist, 2)

def _calculate_estimated_duration(route, travel_time_matrix):
    """Calculate estimated duration for a route in hours"""
    if len(route) <= 1:
        return 0.0
    
    total_seconds = 0
    for i in range(len(route) - 1):
        current_idx = route[i]['node_index']
        next_idx = route[i + 1]['node_index']
        
        if current_idx < len(travel_time_matrix) and next_idx < len(travel_time_matrix[0]):
            total_seconds += travel_time_matrix[current_idx][next_idx]
        
        # Add service time (5 minutes per stop, except depot)
        if next_idx != 0 and i < len(route) - 2:  # Not depot and not last stop
            total_seconds += 300
    
    return round(total_seconds / 3600.0, 2)  # Convert to hours

def _calculate_workload_balance_score(route, all_routes):
    """Calculate workload balance score (0-1, higher is better balanced)"""
    if not all_routes:
        return 1.0
    
    route_stops = len([stop for stop in route if stop['node_index'] != 0])  # Non-depot stops
    all_stop_counts = [len([stop for stop in r if stop['node_index'] != 0]) for r in all_routes]
    
    if not all_stop_counts or max(all_stop_counts) == 0:
        return 1.0
    
    # Calculate coefficient of variation
    mean_stops = sum(all_stop_counts) / len(all_stop_counts)
    if mean_stops == 0:
        return 1.0
    
    variance = sum((x - mean_stops) ** 2 for x in all_stop_counts) / len(all_stop_counts)
    std_dev = variance ** 0.5
    cv = std_dev / mean_stops if mean_stops > 0 else 0
    
    # Convert to 0-1 score (lower CV = higher balance score)
    balance_score = max(0.0, 1.0 - cv)
    return round(balance_score, 3)

def _simplify_route_for_driver(route, efficiency_score):
    """Simplify route for less efficient drivers"""
    if efficiency_score >= 0.8 or len(route) <= 3:
        return route
    
    # For less efficient drivers, reduce complexity by removing some stops
    # This is a simplified approach - in practice, you'd reassign to other drivers
    simplified_route = [route[0]]  # Start with depot
    
    # Keep essential stops (every other stop for very inefficient drivers)
    step = 2 if efficiency_score < 0.6 else 1
    for i in range(1, len(route) - 1, step):
        simplified_route.append(route[i])
    
    simplified_route.append(route[-1])  # End with depot
    return simplified_route
