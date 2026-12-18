import importlib.util
import os
from pathlib import Path


def calculations():
    """Use only context and get_output from the installed local bridge."""
    path = (
        Path(os.environ.get("EXILE_POB_BRIDGE", Path.home() / "Documents" / "PoB2"))
        / "upstream"
        / "client.py"
    )
    if not path.is_file():
        raise ValueError("PoB2 bridge unavailable")
    spec = importlib.util.spec_from_file_location("exile_pob", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    peer = module.PoBClient.find_bridge(timeout=1.5)
    if not peer:
        raise ValueError("Open PoB2 with its bridge enabled")
    context = peer._send_command("context")
    output = peer.get_output(
        [
            "Life",
            "Mana",
            "EnergyShield",
            "Armour",
            "Evasion",
            "FireResist",
            "ColdResist",
            "LightningResist",
            "ChaosResist",
            "CombinedDPS",
        ]
    )
    if peer._send_command("context") != context:
        raise ValueError("Active build changed during calculation")
    context.pop("file", None)
    return {
        "source": "Simulation · active PoB2 window, independent of character import",
        "context": context,
        "output": output,
    }
