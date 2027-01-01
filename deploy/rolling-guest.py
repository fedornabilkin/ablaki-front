"""A read-only guest tab spanning the two application updates. Report counts only."""
import json, shutil, sys, time, traceback
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright

SITE,API='https://ablakin.ru','https://api.ablakin.ru'
OLD='4afc94aef64cefca95aa600f6089e36a44f86c02'
NEW='a5893375d2e3b9eb2c8235bdd5a6416bbd92e60d'

def version(http):
    return http.get(SITE+'/deploy-version.txt?read='+str(time.time_ns()),max_redirects=0,timeout=10000).text().strip()

def verify(pw):
    http=pw.request.new_context()
    assert version(http)==OLD
    browser=pw.chromium.launch(executable_path=shutil.which('google-chrome'))
    page=browser.new_page(viewport={'width':390,'height':820},service_workers='block')
    errors, subs, history, frames, upgrades = [],[],[],[],[]
    def gate(route):
        r=route.request
        if not r.url.startswith((SITE+'/',API+'/')): return route.abort()
        if r.method not in ('GET','OPTIONS') or 'authorization' in r.headers:
            errors.append('write')
            return route.abort()
        route.continue_()
    def ws(sock):
        keys=set()
        def send(raw):
            data=json.loads(raw)
            if data.get('op')=='sub' and data['channel']=='chronicle':
                if keys: errors.append('duplicate')
                keys.add(data['key'])
                subs.append(data['after'])
            elif data.get('op')=='unsub': keys.discard(data.get('key'))
            elif data.get('op')=='sub' and data['channel']!='online': errors.append('channel')
            elif data.get('op') not in ('sub','guest'): errors.append('command')
        def receive(raw):
            data=json.loads(raw)
            if data.get('ready'): upgrades.append(bool(data.get('figures')))
            if data.get('key') in keys and 'data' in data:
                frames.append(data['data']['cursor'])
        sock.on('framesent',send)
        sock.on('framereceived',receive)
    def response(r):
        u=urlsplit(r.url)
        if r.request.method=='GET' and u.path.endswith('/atlas/chronicle') and r.status==200:
            history.append(int(parse_qs(u.query).get('after',['-1'])[0]))
    page.route('**/*',gate)
    page.on('pageerror',lambda _: errors.append('error'))
    page.on('websocket',ws)
    page.on('response',response)
    page.add_init_script("""{
        const Native=window.WebSocket;
        window.WebSocket=class extends Native{
          constructor(...args){super(...args); window.qaGuest=this;
            if(window.qaDisconnect)this.addEventListener('open',()=>this.close());
          }
        }
    }""")
    page.goto(SITE+'/?utm_source=qa_chronicle',wait_until='domcontentloaded')
    page.wait_for_selector('#atlas.spectator .pan-map')
    page.wait_for_selector('.world-activity li')
    for _ in range(100):
        if subs and frames: break
        page.wait_for_timeout(150)
    print('Old guest tab active, initial subscriptions',len(subs),'frames',len(frames),'history reads',len(history))
    assert len(subs)==1 and frames and not errors
    old_cursor=max(frames+[subs[0]])
    for _ in range(90):
        page.wait_for_timeout(12000)
        try:
            if version(http)==NEW: break
        except Exception: continue
    else: raise AssertionError('release timeout')
    print('Client published, tab still open, reconnected',len(subs)-1,'new gateway',any(upgrades))
    assert not page.locator('.walk-to, .world-activity .n-alert').count()
    baseline=max(frames+subs)
    before=len(history)
    page.evaluate('window.qaDisconnect=true; window.qaGuest.close()')
    for _ in range(120):
        if len(history)>before: break
        page.wait_for_timeout(200)
    print('HTTP fallback after disconnect',len(history)>before,'cursor retained', history[-1]>=baseline)
    assert len(history)>before and history[-1]>=baseline>=old_cursor
    count=len(subs)
    page.evaluate('window.qaDisconnect=false')
    for _ in range(200):
        if len(subs)>count: break
        page.wait_for_timeout(200)
    page.wait_for_timeout(2000)
    print('WS after fallback',len(subs)-count,'cursor retained',subs[-1]>=baseline,'errors',len(errors))
    assert len(subs)==count+1 and any(upgrades) and subs[-1]>=baseline and subs==sorted(subs) and not errors
    assert page.evaluate("""()=>{
        const items=Array.from(document.querySelectorAll('.world-activity li'),el=>el.__vnode?.key??[el.querySelector('time')?.dateTime,el.textContent].join(':'));
        return items.length>0&&new Set(items).size===items.length;
    }""")
    assert not page.locator('.walk-to, .world-activity .n-alert').count()
    print('Pass old tab, chronicle rows unique, no write commands')
    browser.close()

try:
    with sync_playwright() as pw: verify(pw)
except Exception as exc:
    print(type(exc).__name__,'line',traceback.extract_tb(sys.exc_info()[2])[-1].lineno)
    sys.exit(1)
