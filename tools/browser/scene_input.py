# Helpers for driving a scene in the local scene host with browser-use.
# The scene's sandboxed iframe runs out of process, so page-level mouse
# events don't reach it: send input to the iframe's own target instead.
# Use inside `browser-use <<'PY' ... PY` with: exec(open(PATH).read())

def scene_target():
    return iframe_target("about:srcdoc")

def _scene_session():
    return cdp("Target.attachToTarget", targetId=scene_target(), flatten=True)["sessionId"]

def scene_js(expr):
    return js(expr, target_id=scene_target())

def scene_mouse(kind, x, y, buttons=1, sid=None):
    """kind: mousePressed | mouseReleased | mouseMoved; x, y in scene px."""
    sid = sid or _scene_session()
    cdp("Input.dispatchMouseEvent", session_id=sid, type=kind, x=x, y=y, button="left",
        buttons=buttons if kind != "mouseReleased" else 0, clickCount=1)

def scene_click(x, y):
    sid = _scene_session()
    scene_mouse("mousePressed", x, y, sid=sid)
    scene_mouse("mouseReleased", x, y, sid=sid)

def scene_drag(x0, y0, x1, y1, steps=8):
    sid = _scene_session()
    scene_mouse("mousePressed", x0, y0, sid=sid)
    for i in range(1, steps + 1):
        scene_mouse("mouseMoved", x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, sid=sid)
    scene_mouse("mouseReleased", x1, y1, sid=sid)

def scene_key(key):
    sid = _scene_session()
    for t in ("keyDown", "keyUp"):
        cdp("Input.dispatchKeyEvent", session_id=sid, type=t, key=key, code=key)
