from ortools.constraint_solver import routing_enums_pb2, pywrapcp

def solve_routes(locs, time_windows, travel_time_matrix, num_vehicles=2, depot=0):
    N = len(locs)
    manager = pywrapcp.RoutingIndexManager(N, num_vehicles, depot)
    routing = pywrapcp.RoutingModel(manager)
    def time_callback(from_index, to_index):
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return int(travel_time_matrix[from_node][to_node])
    transit_callback_index = routing.RegisterTransitCallback(time_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_callback_index)
    horizon = 24*3600
    routing.AddDimension(transit_callback_index, 300, horizon, False, 'Time')
    time_dim = routing.GetDimensionOrDie('Time')
    for idx, (start, end) in enumerate(time_windows):
        index = manager.NodeToIndex(idx)
        time_dim.CumulVar(index).SetRange(int(start), int(end))
    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.seconds = 10
    sol = routing.SolveWithParameters(search_params)
    if sol is None:
        return None
    routes = []
    for v in range(num_vehicles):
        idx = routing.Start(v)
        route = []
        while not routing.IsEnd(idx):
            node = manager.IndexToNode(idx)
            t = sol.Value(time_dim.CumulVar(idx))
            route.append({'node_index': node, 'time': t})
            idx = sol.Value(routing.NextVar(idx))
        node = manager.IndexToNode(idx)
        t = sol.Value(time_dim.CumulVar(idx))
        route.append({'node_index': node, 'time': t})
        routes.append(route)
    return routes
