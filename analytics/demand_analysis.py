"""
Optional Data Science Module: Indore Emergency Demand Hotspot & Category Analysis
Uses Pandas + Scikit-learn KMeans clustering on historical emergency coordinates.

Usage:
  pip install pandas scikit-learn mysql-connector-python
  python analytics/demand_analysis.py --csv database/data/sample_emergencies.csv
"""

import argparse
import json
from pathlib import Path

try:
    import pandas as pd
    from sklearn.cluster import KMeans
except ImportError as exc:
    raise SystemExit(
        f"Missing optional analytics dependency ({exc}). Install with: pip install pandas scikit-learn"
    )


def analyze_demand(df: pd.DataFrame, clusters: int = 3) -> dict:
    category_counts = df["emergency_type"].value_counts().to_dict()
    coords = df[["pickup_latitude", "pickup_longitude"]].dropna()
    hotspots = []
    if len(coords) >= clusters:
        model = KMeans(n_clusters=clusters, n_init=10, random_state=42)
        model.fit(coords)
        for idx, center in enumerate(model.cluster_centers_):
            hotspots.append(
                {
                    "cluster": idx,
                    "latitude": round(float(center[0]), 6),
                    "longitude": round(float(center[1]), 6),
                    "requestCount": int((model.labels_ == idx).sum()),
                }
            )
    return {
        "totalRequests": int(len(df)),
        "byCategory": {str(k): int(v) for k, v in category_counts.items()},
        "hotspots": hotspots,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", type=Path, help="Optional CSV of historical requests")
    args = parser.parse_args()

    if args.csv and args.csv.exists():
        df = pd.read_csv(args.csv)
    else:
        df = pd.DataFrame(
            [
                {"emergency_type": "CARDIAC", "pickup_latitude": 22.7251, "pickup_longitude": 75.8861},
                {"emergency_type": "ACCIDENT", "pickup_latitude": 22.7488, "pickup_longitude": 75.8965},
                {"emergency_type": "PREGNANCY", "pickup_latitude": 22.7032, "pickup_longitude": 75.8622},
                {"emergency_type": "CARDIAC", "pickup_latitude": 22.7265, "pickup_longitude": 75.8850},
                {"emergency_type": "ACCIDENT", "pickup_latitude": 22.7520, "pickup_longitude": 75.8940},
            ]
        )

    summary = analyze_demand(df)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
