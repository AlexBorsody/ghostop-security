"""Run the frontend suite using Chrome and ChromeDriver, with no Python packages."""
import json
import shutil
import subprocess
import time
from contextlib import ExitStack
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DRIVER = "http://127.0.0.1:9515"


def request(path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = Request(DRIVER + path, data=data, headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=15) as response:
        return json.load(response)["value"]


def check():
    with ExitStack() as stack:
        def serve(*args, **kwargs):
            return SimpleHTTPRequestHandler(*args, directory=ROOT, **kwargs)

        server = ThreadingHTTPServer(("127.0.0.1", 0), serve)
        stack.callback(server.server_close)
        Thread(target=server.serve_forever, daemon=True).start()
        stack.callback(server.shutdown)
        driver = subprocess.Popen(["chromedriver", "--port=9515"])
        stack.callback(driver.wait, 10)
        stack.callback(driver.terminate)
        for _ in range(50):
            try:
                request("/status")
                break
            except OSError:
                time.sleep(.1)
        options = {"args": ["--headless=new", "--disable-dev-shm-usage"]}
        chrome = shutil.which("google-chrome") or shutil.which("chromium")
        if chrome:
            options["binary"] = chrome
        session = request("/session", {"capabilities": {"alwaysMatch": {
            "browserName": "chrome", "goog:chromeOptions": options
        }}})["sessionId"]
        path = "/session/" + session
        def script(source):
            return request(path + "/execute/sync", {"script": source, "args": []})

        request(path + "/url", {"url": f"http://127.0.0.1:{server.server_port}/tests/responsive.html"})
        script("document.getElementById('run').click()")
        for _ in range(90):
            result = script("return document.getElementById('result').textContent")
            if "FAIL" in result:
                raise RuntimeError(result)
            if "All browser checks passed." in result:
                print(result)
                break
            time.sleep(1)
        else:
            raise TimeoutError(result)

        # Exercise the native player on both pages. A poster alone is not playback.
        for page in ('/', '/platform/'):
            request(path + "/url", {"url": f"http://127.0.0.1:{server.server_port}" + page})
            script("""
              const video = document.querySelector('#shield video, .shield-tour video');
              if (!video || document.querySelector('#demo, .preview, [data-demo-view]'))
                throw Error('Missing walkthrough or obsolete demo on ' + location.pathname);
              video.muted = true;
              video.play();
            """)
            for _ in range(60):
                if script("const v=document.querySelector('#shield video, .shield-tour video');return v.videoWidth>0 && v.currentTime>0.1"):
                    print("PASS Shield video playback",page)
                    break
                time.sleep(.2)
            else:
                raise RuntimeError('Video did not start on ' + page)


if __name__ == "__main__":
    check()
