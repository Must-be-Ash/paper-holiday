# Open the scene in the local demo host (scene demo on :4780): remount, accept
# the "Open a scene?" dialog with a real click, wait for the scene's iframe.
# Use after exec(open("tools/browser/scene_input.py").read()).
import json as _json, time as _time

def open_scene(timeout=40):
    js("[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Remount scene').click()")
    end = _time.time() + timeout
    while _time.time() < end:
        cdp('Page.captureScreenshot', format='jpeg', quality=10)
        if scene_target():
            _time.sleep(2)
            return True
        r = _json.loads(js("(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Open scene' && b.offsetParent);if(!b)return 'null';const r=b.getBoundingClientRect();return JSON.stringify([r.x+r.width/2,r.y+r.height/2])})()"))
        if r:
            click_at_xy(*r)
        _time.sleep(1.5)
    return False
