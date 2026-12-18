"""Persistência SQLite + histórico de alertas.

O teste central aqui é o "restart": fecha o Store, abre outro no mesmo
arquivo .db e confere que dispositivos, confiáveis, histórico, alertas
(reconhecido/resolvido) e configurações continuam lá — sem ressemear
exemplo nem reusar id. Ping real continua mockado/fora daqui.
"""
from __future__ import annotations

from app import scanner
from app.models import Settings
from app.store import Store


def test_restart_preserva_tudo_sem_ressemear(tmp_path):
    db = tmp_path / "painel.db"
    store = Store(db)
    assert len(store.devices) == 6  # exemplos semeados na primeira vez

    # Dispositivo "real" novo + porta nova depois + marcar confiável.
    device, novo = store.register_seen(
        "10.0.0.50", is_example=False, fonte="ping_real",
        open_ports=[(22, "ssh")])
    assert novo is True
    store.register_seen("10.0.0.50", is_example=False, fonte="ping_real",
                        open_ports=[(22, "ssh"), (3389, "rdp")])
    store.set_trusted(device.id, True)

    # Alerta de porta nova: reconhecer. Alerta de dispositivo novo: resolver.
    alerta_porta = next(a for a in store.alerts if a.tipo.value == "porta_nova")
    store.acknowledge_alert(alerta_porta.id)
    alerta_novo = next(a for a in store.alerts
                       if a.tipo.value == "dispositivo_novo" and a.ip == "10.0.0.50")
    store.resolve_alert(alerta_novo.id)

    store.save_settings(Settings(intervalo_varredura_segundos=600,
                                 alertar_porta_nova=False))
    assert store.simulated_scan()["novos_dispositivos_exemplo"] == ["192.168.0.99"]
    total_dispositivos = len(store.devices)
    total_alertas = len(store.alerts)
    store.close()

    # "Restart": novo Store no mesmo arquivo.
    store2 = Store(db)
    try:
        assert len(store2.devices) == total_dispositivos  # não ressemeou
        assert len(store2.alerts) == total_alertas

        restaurado = store2.find_by_ip("10.0.0.50")
        assert restaurado is not None
        assert restaurado.id == device.id
        assert restaurado.confiavel is True
        assert restaurado.is_example is False
        assert {p.numero for p in restaurado.portas} == {22, 3389}
        tipos_historico = [h.tipo for h in restaurado.historico]
        assert tipos_historico == ["visto", "porta_nova", "porta_nova",
                                   "marcado_confiavel"]

        porta = next(a for a in store2.alerts if a.id == alerta_porta.id)
        assert porta.reconhecido is True and porta.reconhecido_em is not None
        assert porta.resolvido is False
        resolvido = next(a for a in store2.alerts if a.id == alerta_novo.id)
        assert resolvido.resolvido is True and resolvido.resolvido_em is not None
        assert resolvido.reconhecido is True  # resolver implica reconhecer

        assert store2.settings.intervalo_varredura_segundos == 600
        assert store2.settings.alertar_porta_nova is False

        # Rodada simulada persistiu: não "redescobre" o intruso no restart.
        rodada = store2.simulated_scan()
        assert rodada["rodada"] == 2
        assert rodada["novos_dispositivos_exemplo"] == []

        # Id novo não colide com id que já estava no banco.
        outro, _ = store2.register_seen("10.0.0.60", is_example=False,
                                        fonte="ping_real")
        assert outro.id not in {d.id for d in store2.devices.values()
                                if d.ip != "10.0.0.60"}
    finally:
        store2.close()


def test_sumiu_e_voltou_no_historico_persistido(tmp_path):
    db = tmp_path / "painel.db"
    store = Store(db)
    device, _ = store.register_seen("10.0.0.70", is_example=False,
                                    fonte="ping_real")
    store.mark_offline(device)
    assert [a.tipo.value for a in store.alerts
            if a.ip == "10.0.0.70"] == ["dispositivo_sumiu", "dispositivo_novo"]
    store.register_seen("10.0.0.70", is_example=False, fonte="ping_real")
    store.close()

    store2 = Store(db)
    try:
        restaurado = store2.find_by_ip("10.0.0.70")
        assert restaurado.status.value == "online"
        assert [h.tipo for h in restaurado.historico] == ["visto", "sumiu", "voltou"]
    finally:
        store2.close()


def test_store_em_memoria_continua_funcionando():
    store = Store(":memory:")
    try:
        assert store.persistent is False
        assert len(store.devices) == 6
    finally:
        store.close()


def test_env_var_define_caminho_do_banco(tmp_path, monkeypatch):
    db = tmp_path / "via-env.db"
    monkeypatch.setenv("PAINEL_DB_PATH", str(db))
    store = Store()
    try:
        assert store.persistent is True
        assert db.exists()
    finally:
        store.close()


def test_resolver_alerta_via_api(client):
    alerta = client.get("/api/alerts").json()[0]
    assert alerta["resolvido"] is False and alerta["resolvido_em"] is None

    r = client.patch(f"/api/alerts/{alerta['id']}/resolve")
    assert r.status_code == 200
    corpo = r.json()
    assert corpo["resolvido"] is True and corpo["resolvido_em"]
    assert corpo["reconhecido"] is True and corpo["reconhecido_em"]

    # Idempotente: resolver de novo mantém o primeiro horário.
    r2 = client.patch(f"/api/alerts/{alerta['id']}/resolve")
    assert r2.json()["resolvido_em"] == corpo["resolvido_em"]
    assert client.patch("/api/alerts/nao-existe/resolve").status_code == 404


def test_reconhecer_registra_horario_e_e_idempotente(client):
    alerta = client.get("/api/alerts").json()[0]
    r = client.patch(f"/api/alerts/{alerta['id']}/acknowledge").json()
    assert r["reconhecido"] is True and r["reconhecido_em"]
    assert r["resolvido"] is False
    r2 = client.patch(f"/api/alerts/{alerta['id']}/acknowledge").json()
    assert r2["reconhecido_em"] == r["reconhecido_em"]


def test_historico_de_alertas_filtros_e_resumo(client, monkeypatch):
    monkeypatch.setattr(scanner, "ping", lambda ip: (True, 1.0, None))
    client.post("/api/scan/ping", json={"ips": ["10.0.0.50"]})
    client.post("/api/scan/simulated")  # +1 alerta de exemplo

    todos = client.get("/api/alerts").json()
    assert len(todos) == 3
    # Mais recentes primeiro.
    assert todos[0]["criado_em"] >= todos[-1]["criado_em"]

    abertos = client.get("/api/alerts", params={"resolvido": False}).json()
    assert len(abertos) == 3
    assert client.get("/api/alerts", params={"resolvido": True}).json() == []

    do_dispositivo = client.get(
        "/api/alerts",
        params={"dispositivo_id": todos[0]["dispositivo_id"]}).json()
    assert do_dispositivo and all(
        a["dispositivo_id"] == todos[0]["dispositivo_id"]
        for a in do_dispositivo)

    assert len(client.get("/api/alerts", params={"limit": 2}).json()) == 2
    assert client.get("/api/alerts", params={"limit": 0}).status_code == 422

    resumo = client.get("/api/alerts/summary").json()
    assert resumo["total"] == 3
    assert resumo["abertos"] == 3
    assert resumo["reconhecidos"] == 0
    assert resumo["resolvidos"] == 0
    assert resumo["por_tipo"] == {"dispositivo_novo": 3}

    client.patch(f"/api/alerts/{todos[0]['id']}/acknowledge")
    client.patch(f"/api/alerts/{todos[1]['id']}/resolve")
    resumo = client.get("/api/alerts/summary").json()
    assert (resumo["abertos"], resumo["reconhecidos"],
            resumo["resolvidos"]) == (1, 1, 1)

    dash = client.get("/api/dashboard").json()
    assert dash["alertas_abertos"] == 2
    assert dash["alertas_resolvidos"] == 1


def test_historico_do_dispositivo_via_api(client):
    device = client.get("/api/devices",
                        params={"search": "desconhecido"}).json()[0]
    client.patch(f"/api/devices/{device['id']}/trusted",
                 json={"confiavel": True})
    historico = client.get(f"/api/devices/{device['id']}/history").json()
    assert [h["tipo"] for h in historico] == ["visto", "marcado_confiavel"]
    assert client.get("/api/devices/nao-existe/history").status_code == 404
