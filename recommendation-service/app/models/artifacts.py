"""Artifact loader, registry pointer manager, and atomic version rollback."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.core.config import CONFIG


class ArtifactStore:
    """Manages versioned model artifacts on disk with atomic pointer swap & rollback."""

    def __init__(self, artifacts_dir: Optional[Path] = None) -> None:
        self.root = Path(artifacts_dir or CONFIG.artifacts_dir)
        self.registry_path = self.root / "registry.json"
        for sub in ("popularity", "collaborative", "content", "associations"):
            subdir = self.root / sub
            if not subdir.exists():
                subdir.mkdir(parents=True, exist_ok=True)

    def _read_registry(self) -> Dict[str, Any]:
        if not self.registry_path.exists():
            return {"active_version": None, "previous_version": None, "versions": []}
        return json.loads(self.registry_path.read_text(encoding="utf-8"))

    def _write_registry(self, payload: Dict[str, Any]) -> None:
        tmp = self.registry_path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        tmp.replace(self.registry_path)

    def save_artifact(self, subdir: str, filename: str, data: Dict[str, Any]) -> Path:
        target = self.root / subdir / filename
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        tmp.replace(target)
        return target

    def load_artifact(self, subdir: str, filename: str) -> Optional[Dict[str, Any]]:
        target = self.root / subdir / filename
        if not target.exists():
            return None
        return json.loads(target.read_text(encoding="utf-8"))

    def register_and_promote(self, metadata: Dict[str, Any]) -> Dict[str, Any]:
        registry = self._read_registry()
        previous = registry.get("active_version")
        version_id = metadata["version_id"]
        versions: List[Dict[str, Any]] = [
            v for v in registry.get("versions", []) if v.get("version_id") != version_id
        ]
        versions.insert(0, metadata)
        registry["previous_version"] = previous
        registry["active_version"] = version_id
        registry["versions"] = versions[:20]
        self._write_registry(registry)
        return registry

    def rollback(self) -> Dict[str, Any]:
        registry = self._read_registry()
        prev = registry.get("previous_version")
        if not prev:
            raise ValueError("No previous model version available for rollback.")
        current = registry.get("active_version")
        registry["active_version"] = prev
        registry["previous_version"] = current
        for v in registry.get("versions", []):
            if v.get("version_id") == prev:
                v["status"] = "active"
            elif v.get("version_id") == current:
                v["status"] = "rolled_back"
        self._write_registry(registry)
        return registry

    def get_active_version(self) -> Optional[str]:
        return self._read_registry().get("active_version")

    def list_versions(self) -> List[Dict[str, Any]]:
        return self._read_registry().get("versions", [])
