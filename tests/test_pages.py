from fastapi.testclient import TestClient

from tests import test_api  # noqa: F401  (makes sure a model file exists before the app is imported)
from app.main import app

client = TestClient(app)


def test_home_page():
    r = client.get("/")
    assert r.status_code == 200
    assert "Churn Predictor" in r.text


def test_predictor_page():
    r = client.get("/predictor")
    assert r.status_code == 200
    assert "Predict churn" in r.text


def test_stats_has_defaults_for_every_field():
    r = client.get("/stats")
    assert r.status_code == 200
    data = r.json()
    assert len(data["defaults"]) == 19
    assert data["averages"]["service_calls"] > 0


def test_sample_csv_download():
    r = client.get("/sample.csv")
    assert r.status_code == 200
    assert r.text.startswith("state,")