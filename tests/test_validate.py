"""--validate must read the configuration, not just look for words in it."""
import copy

import pytest
import search_cli as cli


@pytest.fixture
def config():
    return copy.deepcopy(cli.load_config())


def failed(config):
    return [label for label, ok in cli.config_checks(config) if not ok]


def test_shipped_configuration_passes(config):
    assert failed(config) == []
    assert cli.main(["--validate"]) == 0


def drop_caps(c):
    del c["compose"]["services"]["searxng"]["cap_drop"]


def add_cap(c):
    c["compose"]["services"]["valkey"]["cap_add"] = ["NET_ADMIN"]


def open_port(c):
    c["compose"]["services"]["searxng"]["ports"] = ["8080:8080"]


def open_valkey(c):
    c["compose"]["services"]["valkey"]["ports"] = ["127.0.0.1:6379:6379"]


def writable_config(c):
    c["compose"]["services"]["searxng"]["volumes"] = ["./searxng:/etc/searxng:rw"]


def valkey_online(c):
    c["compose"]["networks"]["cache_net"]["internal"] = False


def writable_root(c):
    c["compose"]["services"]["searxng"]["read_only"] = False


def hardcoded_secret(c):
    c["settings"]["server"]["secret_key"] = "abc"


def all_default_engines(c):
    c["settings"]["use_default_settings"] = True


def unlisted_engine(c):
    c["settings"]["engines"].append({"name": "reddit", "disabled": False})


def no_contact(c):
    c["settings"]["general"]["contact_url"] = False


def get_method(c):
    c["settings"]["server"]["method"] = "GET"


def no_image_proxy(c):
    c["settings"]["server"]["image_proxy"] = False


def autocomplete(c):
    c["settings"]["search"]["autocomplete"] = "duckduckgo"


def metrics(c):
    c["settings"]["general"]["enable_metrics"] = True


def keep_log(c):
    c["compose"]["services"]["searxng"]["logging"] = {"driver": "json-file"}


def limiter_off(c):
    c["settings"]["server"]["limiter"] = False


def limiter_bypassed(c):
    c["limiter"]["botdetection"]["ip_lists"]["pass_ip"].append("172.16.0.0/12")


@pytest.mark.parametrize("weaken", [
    drop_caps, add_cap, open_port, open_valkey, writable_config, valkey_online, writable_root, hardcoded_secret,
    all_default_engines, unlisted_engine, no_contact, get_method, no_image_proxy, autocomplete, metrics, keep_log,
    limiter_off, limiter_bypassed,
])
def test_each_weakened_setting_is_caught(config, weaken):
    weaken(config)
    assert len(failed(config)) >= 1, weaken.__name__
