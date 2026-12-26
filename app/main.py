from pathlib import Path
import os

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.routers import predict, stats, upload

app = FastAPI(title="Customer Churn Prediction API", version="1.1.0")

app.include_router(predict.router, prefix="/predict", tags=["predict"])
app.include_router(upload.router, prefix="/upload", tags=["upload"])
app.include_router(stats.router)

STATIC_DIR = Path(__file__).parent / "static"
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/", include_in_schema=False)
def home():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/predictor", include_in_schema=False)
def predictor_page():
    return FileResponse(STATIC_DIR / "predictor.html")


@app.get("/health")
def health():
    model_path = "app/models/churn_pipeline.pkl"
    model_loaded = os.path.exists(model_path)
    return {"status": "healthy" if model_loaded else "unhealthy", "model_loaded": model_loaded}