"""Testes da API. Ping real é mockado — teste não escaneia rede nenhuma."""
from __future__ import annotations

import pytest
from app import scanner

# A fixture `client` mora no conftest.py (SQLite temporário por teste).


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_dispositivos_de_exemplo_marcados(client):
    devices = client.get("/api/devices").json()
    assert len(devices) == 6
    assert all(d["is_example"] is True for d in devices)
    assert all(d["hostname"].startswith("exemplo-") for d in devices)


def test_dashboard_conta_e_avisa_exemplo(client):
    d = client.get("/api/dashboard").json()
    assert d["total_dispositivos"] == 6
    assert d["online_agora"] == 5
    assert d["nao_confiaveis"] == 1
    assert d["contem_dados_de_exemplo"] is True


def test_busca_e_filtros(client):
    assert len(client.get("/api/devices", params={"search": "impressora"}).json()) == 1
    assert len(client.get("/api/devices", params={"status": "offline"}).json()) == 1
    com_80 = client.get("/api/devices", params={"port": 80}).json()
    assert {d["ip"] for d in com_80} == {"192.168.0.1", "192.168.0.30"}


def test_detalhe_e_portas(client):
    device = client.get("/api/devices", params={"search": "desconhecido"}).json()[0]
    detalhe = client.get(f"/api/devices/{device['id']}").json()
    assert detalhe["confiavel"] is False
    portas = client.get(f"/api/devices/{device['id']}/ports").json()
    assert {p["numero"] for p in portas} == {23, 8080}


def test_dispositivo_inexistente_404(client):
    assert client.get("/api/devices/nao-existe").status_code == 404
    assert client.get("/api/devices/nao-existe/ports").status_code == 404


def test_marcar_confiavel(client):
    device = client.get("/api/devices", params={"search": "desconhecido"}).json()[0]
    r = client.patch(f"/api/devices/{device['id']}/trusted", json={"confiavel": True})
    assert r.status_code == 200 and r.json()["confiavel"] is True


def test_alerta_inicial_e_reconhecer(client):
    alertas = client.get("/api/alerts", params={"tipo": "dispositivo_novo"}).json()
    assert len(alertas) == 1 and alertas[0]["is_example"] is True
    r = client.patch(f"/api/alerts/{alertas[0]['id']}/acknowledge")
    assert r.json()["reconhecido"] is True
    assert client.patch("/api/alerts/nao-existe/acknowledge").status_code == 404


def test_scan_simulado_descobre_exemplo_e_alerta(client):
    r = client.post("/api/scan/simulated").json()
    assert r["modo"] == "simulado"
    assert r["novos_dispositivos_exemplo"] == ["192.168.0.99"]
    novo = client.get("/api/devices", params={"search": "192.168.0.99"}).json()[0]
    assert novo["is_example"] is True
    # Segunda rodada não duplica.
    assert client.post("/api/scan/simulated").json()["novos_dispositivos_exemplo"] == []


def test_ping_real_mockado_cria_dispositivo_e_alerta(client, monkeypatch):
    monkeypatch.setattr(scanner, "ping", lambda ip: (True, 1.23, None))
    r = client.post("/api/scan/ping", json={"ips": ["10.0.0.50"]}).json()
    assert r[0]["respondeu"] is True and r[0]["dispositivo_novo"] is True
    device = client.get("/api/devices", params={"search": "10.0.0.50"}).json()[0]
    assert device["is_example"] is False and device["fonte"] == "ping_real"
    alertas = [a for a in client.get("/api/alerts").json() if a["ip"] == "10.0.0.50"]
    assert len(alertas) == 1 and alertas[0]["tipo"] == "dispositivo_novo"
    # Ping de novo no mesmo IP: não é novo, não duplica alerta.
    r2 = client.post("/api/scan/ping", json={"ips": ["10.0.0.50"]}).json()
    assert r2[0]["dispositivo_novo"] is False
    assert len([a for a in client.get("/api/alerts").json() if a["ip"] == "10.0.0.50"]) == 1


def test_ping_porta_nova_gera_alerta(client, monkeypatch):
    monkeypatch.setattr(scanner, "ping", lambda ip: (True, 1.0, None))
    monkeypatch.setattr(scanner, "check_common_ports", lambda ip: [(22, "ssh")])
    client.post("/api/scan/ping", json={"ips": ["10.0.0.51"], "verificar_portas_comuns": True})
    # Agora aparece uma porta a mais: tem que alertar.
    monkeypatch.setattr(scanner, "check_common_ports",
                        lambda ip: [(22, "ssh"), (3389, "rdp")])
    client.post("/api/scan/ping", json={"ips": ["10.0.0.51"], "verificar_portas_comuns": True})
    alertas = [a for a in client.get("/api/alerts", params={"tipo": "porta_nova"}).json()
               if a["ip"] == "10.0.0.51"]
    assert len(alertas) == 1 and "3389" in alertas[0]["mensagem"]


def test_ping_ip_invalido_e_limite_de_lista(client):
    r = client.post("/api/scan/ping", json={"ips": ["nao-e-ip; rm -rf /"]}).json()
    assert r[0]["respondeu"] is False and r[0]["erro"]
    # CIDR/faixa não é aceito: só IP literal informado.
    r = client.post("/api/scan/ping", json={"ips": ["192.168.0.0/24"]}).json()
    assert r[0]["respondeu"] is False and r[0]["erro"]
    # Lista gigante é recusada na validação.
    assert client.post("/api/scan/ping",
                       json={"ips": ["10.0.0.1"] * 21}).status_code == 422
    assert client.post("/api/scan/ping", json={"ips": []}).status_code == 422


def test_validate_ip():
    assert scanner.validate_ip(" 192.168.0.1 ") == "192.168.0.1"
    for ruim in ["", "localhost", "192.168.0.0/24", "999.1.1.1", "1.2.3.4;id"]:
        with pytest.raises(ValueError):
            scanner.validate_ip(ruim)


def test_export_csv(client):
    r = client.get("/api/export/csv")
    assert r.status_code == 200
    linhas = r.text.strip().splitlines()
    assert linhas[0].startswith("ip,hostname")
    assert len(linhas) == 7  # cabeçalho + 6 exemplos
    assert "exemplo-roteador" in r.text


def test_settings(client):
    s = client.get("/api/settings").json()
    assert s["alertar_dispositivo_novo"] is True
    s["intervalo_varredura_segundos"] = 600
    assert client.put("/api/settings", json=s).json()["intervalo_varredura_segundos"] == 600
    s["intervalo_varredura_segundos"] = 5  # abaixo do mínimo
    assert client.put("/api/settings", json=s).status_code == 422
