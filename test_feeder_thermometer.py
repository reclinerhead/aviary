# The feeder scene's thermometer (#737): the numbers the model is built from
# (tools/blender/thermometer.py) and the model the web app ships
# (web/public/models/thermometer.glb). The page reads the scale out of the
# model itself, so what is held together here is the script and the file:
# a change to the scale without a rebuild fails.
#
# Nothing here needs Blender: the script's numbers import without it, and a
# .glb's description is plain JSON behind a twelve-byte header.

import importlib.util
import json
import os
import struct

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "tools", "blender", "thermometer.py")
MODEL = os.path.join(HERE, "web", "public", "models", "thermometer.glb")

spec = importlib.util.spec_from_file_location("feeder_thermometer", SCRIPT)
th = importlib.util.module_from_spec(spec)
spec.loader.exec_module(th)


def model_json():
    with open(MODEL, "rb") as f:
        data = f.read()
    magic, _version, _length = struct.unpack("<4sII", data[:12])
    assert magic == b"glTF"
    size, kind = struct.unpack("<I4s", data[12:20])
    assert kind == b"JSON"
    return json.loads(data[20:20 + size])


def test_the_two_scales_agree_where_they_must():
    # Minus forty is minus forty on both, and water freezes at 32.
    assert th.f_to_c(-40) == pytest.approx(-40)
    assert th.z_of_c(th.f_to_c(-40)) == pytest.approx(th.z_of_c(-40))
    assert th.z_of_c(th.f_to_c(32)) == pytest.approx(th.z_of_c(0))
    assert th.z_of_c(th.f_to_c(50)) == pytest.approx(th.z_of_c(10))


def test_every_printed_number_is_on_the_scale():
    for c in th.C_LABELS:
        assert th.C_MIN <= c <= th.C_MAX
    for f in th.F_LABELS:
        assert th.C_MIN <= th.f_to_c(f) <= th.C_MAX
    assert th.z_of_c(th.C_MAX) < th.BOARD_TOP_Z
    assert th.z_of_c(th.C_MIN) > th.COLUMN_FOOT_Z > 0


def test_the_column_reaches_the_reading_and_stops_at_the_ends():
    for c in (-40, -17.5, 0, 21, 50):
        assert th.COLUMN_FOOT_Z + th.column_height(c) == pytest.approx(th.z_of_c(c))
    assert th.column_height(-60) == th.column_height(th.C_MIN)
    assert th.column_height(80) == th.column_height(th.C_MAX)
    props = th.column_properties()
    for c in (-40, 0, 50):
        assert (props["column_at_min"] + (c - props["c_min"]) * props["column_per_c"]
                == pytest.approx(th.column_height(c)))


def test_the_committed_model_carries_the_scripts_scale():
    nodes = {n["name"]: n for n in model_json()["nodes"]}
    assert nodes["thermometer"]["extras"] == pytest.approx(th.column_properties())


def test_the_committed_model_has_the_parts_the_page_moves():
    doc = model_json()
    nodes = {n["name"]: n for n in doc["nodes"]}
    for part in ("board", "print", "tube", "bulb", "column", "glint", "snowcap",
                 "drift"):
        assert part in nodes, part
    # The column is one unit tall from its own foot: the page's stretch is
    # its height. Its foot sits at the script's height (the file is Y up).
    column = nodes["column"]
    assert column["translation"][1] == pytest.approx(th.COLUMN_FOOT_Z)
    position = doc["meshes"][column["mesh"]]["primitives"][0]["attributes"]["POSITION"]
    accessor = doc["accessors"][position]
    assert accessor["min"][1] == pytest.approx(0.0)
    assert accessor["max"][1] == pytest.approx(1.0)
