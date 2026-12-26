"""Small helper endpoints for the web interface.

/stats      -> average values from data/train.csv (used to pre-fill the form and for the comparison card)
/sample.csv -> the 20-row sample file for the batch tab
"""
from functools import lru_cache
from pathlib import Path

import pandas as pd
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.services.preprocessing import CATEGORICAL, EXPECTED_COLUMNS

router = APIRouter()
DATA_DIR = Path(__file__).resolve().parents[2] / "data"


@lru_cache(maxsize=1)
def _build_stats() -> dict:
    df = pd.read_csv(DATA_DIR / "train.csv")
    defaults = {}
    for col in EXPECTED_COLUMNS:
        if col in CATEGORICAL:
            defaults[col] = str(df[col].mode()[0])
        elif pd.api.types.is_integer_dtype(df[col]):
            defaults[col] = int(round(df[col].mean()))
        else:
            defaults[col] = round(float(df[col].mean()), 2)
    return {
        "rows": int(len(df)),
        "defaults": defaults,
        "averages": {
            "service_calls": round(float(df["number_customer_service_calls"].mean()), 2),
            "day_minutes": round(float(df["total_day_minutes"].mean()), 1),
            "account_length": round(float(df["account_length"].mean()), 1),
            "intl_plan_rate": round(float((df["international_plan"] == "yes").mean()), 3),
        },
    }


@router.get("/stats", include_in_schema=False)
def stats():
    try:
        return _build_stats()
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="data/train.csv not found")


@router.get("/sample.csv", include_in_schema=False)
def sample_csv():
    path = DATA_DIR / "sample_upload.csv"
    if not path.exists():
        raise HTTPException(status_code=404, detail="sample file not found")
    return FileResponse(path, media_type="text/csv", filename="sample_upload.csv")