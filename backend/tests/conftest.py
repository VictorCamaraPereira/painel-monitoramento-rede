import os
import sys
from pathlib import Path

# Garante que `import app...` funciona rodando pytest de qualquer pasta.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Importar app.main não pode criar o painel.db de verdade durante os testes:
# o store global nasce em memória e cada teste troca por um SQLite temporário.
os.environ.setdefault("PAINEL_DB_PATH", ":memory:")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import main  # noqa: E402
from app.store import Store  # noqa: E402


@pytest.fixture()
def client(monkeypatch, tmp_path):
    # Store limpo por teste (exemplos semeados de novo), mas em SQLite de
    # arquivo temporário: a suíte inteira exercita a persistência de verdade.
    store = Store(tmp_path / "painel-teste.db")
    monkeypatch.setattr(main, "store", store)
    yield TestClient(main.app)
    store.close()
