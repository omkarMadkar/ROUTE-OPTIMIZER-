import os, traceback
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Dict, Optional
from .predictor import Predictor
from .optimizer import solve_routes
from .train_model import main as train_main

app = FastAPI(title='Q-Commerce Routing UI API')

app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['*'], allow_headers=['*'])

front_dir = os.path.join(os.path.dirname(__file__), '..', 'frontend')
app.mount('/static', StaticFiles(directory=front_dir), name='static')

predictor = Predictor()

class Location(BaseModel):
    id: str
    lat: float
    lon: float

class Order(BaseModel):
    order_id: str
    store: Location
    customer: Location
    earliest: Optional[int] = 0
    latest: Optional[int] = 24*3600

class PlanRequest(BaseModel):
    orders: List[Order]
    num_riders: int = 2
    depot: Optional[Location] = None

@app.get('/')
def index():
    return FileResponse(os.path.join(front_dir, 'index.html'))

@app.post('/train')
def train():
    try:
        train_main()
        return {'status':'trained'}
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

@app.post('/predict-travel-time')
def predict_tt(payload: Dict):
    try:
        origin = payload.get('origin')
        dest = payload.get('dest')
        ts_iso = payload.get('ts_iso')
        secs = predictor.predict_leg_seconds(origin, dest, ts_iso)
        return {'seconds': secs}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post('/plan-route')
def plan_route(req: PlanRequest):
    locs = []; tw = []
    if req.depot is None:
        first = req.orders[0].store
        depot = {'id':'depot','lat': first.lat, 'lon': first.lon}
    else:
        depot = {'id':req.depot.id, 'lat': req.depot.lat, 'lon': req.depot.lon}
    locs.append(depot); tw.append((0,24*3600))
    for o in req.orders:
        store_loc = {'id': o.store.id, 'lat': o.store.lat, 'lon': o.store.lon}
        cust_loc = {'id': o.customer.id, 'lat': o.customer.lat, 'lon': o.customer.lon}
        locs.append(store_loc); locs.append(cust_loc)
        tw.append((0,24*3600)); tw.append((o.earliest or 0, o.latest or 24*3600))
    N = len(locs)
    tmat = [[0]*N for _ in range(N)]
    for i in range(N):
        for j in range(N):
            if i==j: continue
            origin = {'lat': locs[i]['lat'], 'lon': locs[i]['lon']}
            dest = {'lat': locs[j]['lat'], 'lon': locs[j]['lon']}
            tmat[i][j] = int(predictor.predict_leg_seconds(origin, dest, None))
    routes = solve_routes(locs, tw, tmat, num_vehicles=req.num_riders, depot=0)
    if routes is None:
        raise HTTPException(status_code=500, detail='No feasible solution found')
    mapped = []
    for r in routes:
        mapped_r = []
        prev_idx = None
        for step in r:
            idx = step['node_index']
            leg_dur = None
            if prev_idx is not None:
                leg_dur = tmat[prev_idx][idx]
            mapped_r.append({'loc_id': locs[idx]['id'], 'arrival_time_sec': step['time'], 'leg_duration_sec': leg_dur})
            prev_idx = idx
        mapped.append(mapped_r)
    return {'routes': mapped, 'travel_time_matrix_sample': tmat[:min(10,len(tmat))]}

@app.get('/metrics')
def metrics():
    data_dir = os.path.join(os.path.dirname(__file__), '..', 'data')
    csvs = [f for f in os.listdir(data_dir) if f.lower().endswith('.csv')]
    info = {'csv_files': csvs}
    return info
