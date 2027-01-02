"""Read only the public guest map on ordinary test. Report aggregates only."""
import json
import math
import shutil
import sys
from urllib.parse import urlsplit, parse_qs

from playwright.sync_api import sync_playwright

SITE = 'http://94.250.251.94:3181'
API = 'http://94.250.251.94:3180'
SHA = 'ccb5f7202a487555f13593e7916d2236f2c0eb61'
stage = 'start'


def mark(name):
    global stage
    stage = name
    print(name, flush=True)


def read(http, query):
    response = http.get(API + '/v1/world/atlas' + query, timeout=12000, max_redirects=0)
    assert response.status == 200 and 'no-store' in response.headers.get('cache-control', '')
    return response.json()


def yard(http):
    queue = ['']
    for query in queue:
        if len(queue) > 64:
            break
        data = read(http, query)
        queue.extend('?id=' + str(n['id']) for n in data['items'] if n['type'] in ('COUNTRY','REGION','SETTLEMENT'))
        for market in data['items']:
            if market.get('map_kind')=='market' and market['status']=='active':
                shelf=http.get(API+'/v1/world/atlas?view=stalls&id='+str(market['id']),timeout=12000,max_redirects=0)
                if shelf.status==404:
                    print('Public market closed')
                    continue
                assert shelf.status==200
                offer=shelf.json()
                assert set(offer)=={'items','categories'}
                goods=offer['items']
                assert all(set(item)=={'item_code','name','quantity','category'} and item['quantity']>0 for item in goods)
                print('Public stock types',len(goods),'units',sum(i['quantity'] for i in goods),
                      'seed or crop types',sum(i['item_code'] in ('world-carrot','world-carrot-seed') for i in goods))
                break
        for n in data['items']:
            if n.get('plot_kind') != 'campsite' or 'бота' not in n['label'].lower():
                continue
            for item in read(http, '?id=' + str(n['id']))['items']:
                if item['type'] == 'BUILDING' and item['status'] == 'active':
                    page = read(http, '?id=' + str(item['id']))
                    assert page['path'][-2]['id'] == n['id']
                    return item['id'], n['id']
    raise AssertionError('public campsite unavailable')


def check_pan(page, width, focus):
    # Only aggregate counts leave the browser. Compare SVG origins, not animated feet.
    def sample():
        return page.evaluate("""id => {
            const xy = el => { const p=el.getScreenCTM(); return [p.e,p.f]; };
            const map = document.querySelector('.pan-map').getBoundingClientRect();
            return {centre: xy(document.querySelector('g.centre[data-source-id="'+id+'"]')),
              walkers: [...document.querySelectorAll('g.walker:not(.walking)')].map(xy),
              box: [map.left,map.top,map.width,map.height]};
        }""",focus)
    initial = sample()
    left, top, w, h = initial['box']
    x, y = left + w*.72, top + h*.66
    cdp = page.context.new_cdp_session(page) if width < 600 else None
    if cdp:
        cdp.send('Input.dispatchTouchEvent',dict(type='touchStart',touchPoints=[dict(x=x,y=y)]))
    else:
        page.mouse.move(x,y)
        page.mouse.down()
    checks = 0
    for i in range(1,11):
        a,b = x-w*.37*i/10,y-w*.19*i/10
        if cdp:
            cdp.send('Input.dispatchTouchEvent',dict(type='touchMove',touchPoints=[dict(x=a,y=b)]))
        else:
            page.mouse.move(a,b)
        page.wait_for_timeout(65)
        if i not in (4,8,10):
            continue
        live=sample()
        dx,dy = (u-v for u,v in zip(live['centre'],initial['centre']))
        assert dx < -5
        for u,v in initial['walkers']:
            if left+10 < u+dx < left+w-10 and top+10 < v+dy < top+h-10:
                assert any(math.hypot(px-u-dx,py-v-dy)<2 for px,py in live['walkers'])
                checks += 1
    if cdp:
        cdp.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
        cdp.detach()
    else:
        page.mouse.up()
    print('Passed pan',width,'stationary samples',checks)


def run(browser, width, focus, camp, *, check_focus=False, observe=False):
    page = browser.new_page(viewport={'width':width, 'height':840}, is_mobile=width < 600,
                            has_touch=width < 600, service_workers='block')
    errors, frames, subs, signals = [], [], [], []

    def gate(route):
        req = route.request
        if not req.url.startswith((SITE+'/', API+'/')):
            route.abort()
        elif req.method not in ('GET','OPTIONS') or 'authorization' in req.headers:
            errors.append(1)
            route.abort()
        else:
            route.continue_()

    def track(ws):
        def sent(raw):
            data = json.loads(raw)
            if data.get('op') == 'sub':
                subs.append(data['channel'])
                if data['channel'] == 'figures':
                    frames.append(data['key'])
                    if data['node'] != camp:
                        errors.append(2)
            elif data.get('op') not in ('guest', 'unsub'):
                errors.append(3)

        def received(raw):
            data = json.loads(raw)
            if data.get('key') in frames:
                if data.get('data') not in ({'ready':True}, {'changed':True}):
                    errors.append(4)
                signals.append(True)
        ws.on('framesent', sent)
        ws.on('framereceived', received)

    page.route('**/*', gate)
    page.on('websocket', track)
    page.on('pageerror', lambda _: errors.append(5))
    with page.expect_response(lambda r: 'view=figures' in r.url and r.request.method=='GET', timeout=24000) as result:
        page.goto(SITE+'/?atlas='+str(focus)+'&utm_source=qa_figures', wait_until='domcontentloaded')
        page.locator('#atlas.spectator .pan-map').first.wait_for(timeout=16000)
    response = result.value
    assert response.status == 200 and 'no-store' in response.headers.get('cache-control','')
    data = response.json()
    assert set(data) == {'figures'} and len(data['figures']) <= 100
    for figure in data['figures']:
        assert set(figure) <= {'at','legs'} and len(figure['at']) == 3
        assert all(isinstance(x,int) for x in figure['at'])
        for leg in figure.get('legs', []):
            assert len(leg) == 7 and all(math.isfinite(x) for x in leg)
    for _ in range(50):
        if signals and 'chronicle' in subs:
            break
        page.wait_for_timeout(200)
    page.wait_for_timeout(1300)
    print('width', width, 'frame bytes',len(response.body()),'figures',len(data['figures']),
          'in transit',sum('legs' in r for r in data['figures']), 'drawn',page.locator('.walker').count(),
          'socket ready',bool(signals), 'errors',len(errors))
    assert signals and 'chronicle' in subs and not errors
    assert set(subs) <= {'figures','chronicle','online'}
    assert parse_qs(urlsplit(page.url).query).get('utm_source') == ['qa_figures']
    assert page.locator('g.walkers').count() <= 1
    assert not page.locator('.walk-to').count()
    if observe:
        observe_morning(page, errors, signals)
        assert not page.locator('.walk-to').count() and not errors
        page.close()
        return
    if check_focus:
        here = sum(1 for row in data['figures'] if 'legs' not in row and row['at'][0] == focus)
        print('focused yard', 'stationary',here,'drawn', page.locator('.walker').count())
        assert page.locator('.walker').count() >= here
        if here:
            check_pan(page,width,focus)
            assert not errors and not page.locator('.walk-to').count()
    if width == 320 and not check_focus:
        level = page.locator('#atlas .viewport .level')
        old = int(level.text_content().strip().split()[-1])
        start = page.evaluate('performance.now()')
        page.locator('.trail button').last.click()
        page.wait_for_function("id=>new URL(location.href).searchParams.get('atlas')===id", arg=str(camp))
        # History changes first. The page keeps the previous frame until the map arrives.
        page.wait_for_function("d=>document.querySelector('#atlas .viewport .level')?.textContent.trim().endsWith(' '+d)", arg=old-1,timeout=18000)
        print('Time to parent map in ms', round(page.evaluate('performance.now()')-start))
        assert not page.locator('.walker, .walk-to').count()
        page.go_back()
        page.wait_for_function("id=>new URL(location.href).searchParams.get('atlas')===id", arg=str(focus))
        page.wait_for_selector(f'g.centre[data-source-id="{focus}"]', timeout=14000)
        assert int(level.text_content().strip().split()[-1]) == old
        assert not page.locator('.walk-to').count() and not errors
        assert parse_qs(urlsplit(page.url).query).get('utm_source') == ['qa_figures']
        print('Passed guest 6-5-6 and back without commands')
    page.close()


def observe_morning(page, errors, signals):
    """One guest viewport. Observe ordinary requests only. Never log names, IDs, positions or routes."""
    from time import gmtime, strftime
    print("Start guest observation UTC", strftime("%H:%M:%S", gmtime()), flush=True)
    snapshots = []
    def count(response):
        if 'view=figures' not in response.url or response.request.method != 'GET':
            return
        if response.status != 200:
            errors.append(6)
            return
        data = response.json()
        if set(data) != {'figures'} or any(set(f) - {'at','legs'} for f in data['figures']):
            errors.append(7)
            return
        snapshots.append(sum(bool(f.get('legs')) for f in data['figures']))
    page.on("response", count)
    page.set_default_timeout(16000)
    # Count only consecutive visible frames with actual geometric displacement.
    page.evaluate("""() => {
        const v = window.dawn = {visible:0, moved:0, steps:0, peak:0, sampled:0};
        const prior = new WeakMap();
        window.morningTimer = setInterval(() => {
            const root = document.querySelector('#atlas.spectator .pan-map');
            if (!root || document.hidden) return;
            v.sampled++;
            const b = root.getBoundingClientRect();
            let current = 0, seen = false, step = false;
            for (const el of root.querySelectorAll('g.walker.walking')) {
                const box = el.getBoundingClientRect();
                if (box.right < Math.max(b.left,0) || box.left > Math.min(b.right,innerWidth) ||
                    box.bottom < Math.max(b.top,0) || box.top > Math.min(b.bottom, innerHeight)) continue;
                const mat = el.getScreenCTM();
                if (!mat) continue;
                const foot = el.querySelector('.foot')?.getAttribute('transform');
                const prev = prior.get(el);
                if (prev && prev.sample + 1 === v.sampled) {
                    const change = Math.hypot(mat.e - prev.x, mat.f - prev.y);
                    if (change > .01 && change < 100) {
                        seen = true;
                        if (foot && prev.foot && foot !== prev.foot) step = true;
                    }
                }
                prior.set(el, {x:mat.e,y:mat.f,sample:v.sampled,foot});
                current++;
            }
            if (current) v.visible++;
            if (seen) v.moved++;
            if (step) v.steps++;
            v.peak = Math.max(v.peak, current);
        }, 220);
    }""")
    # Hourly job opening from test_counts 164932989030. Stop at the first
    # observed stride, or 120 seconds after funding is due. No extra HTTP loop.
    from time import time
    dawn = 1798870520 + 705
    assert dawn - 105 <= time() <= dawn + 60
    while time() < dawn + 120:
        page.wait_for_timeout(5000)
        counts = page.evaluate("() => window.dawn")
        print("Guest UTC", strftime("%H:%M:%S", gmtime()), counts,
              "figure GET",len(snapshots),"moving responses",sum(n>0 for n in snapshots),
              "signals",len(signals),"errors",len(errors), flush=True)
        assert counts["sampled"] > 0 and not errors
        if counts["moved"] and counts["steps"] and any(snapshots):
            break
    page.evaluate("clearInterval(window.morningTimer)")


def morning():
    with sync_playwright() as pw:
        http = pw.request.new_context()
        res = http.get(SITE+'/deploy-version.txt?deploy='+SHA, max_redirects=0)
        assert res.status == 200 and res.text().strip() == SHA
        print('Ordinary test', SHA)
        focus, camp = yard(http)
        options = read(http, '?id=' + str(camp))['items']
        focus = next((r['id'] for r in options if r['status']=='active'
                      and 'огород' in r['label'].casefold()),focus)
        browser = pw.chromium.launch(executable_path=shutil.which('google-chrome'))
        try:
            run(browser, 1680, focus, camp, observe=True)
        finally:
            browser.close()
        print('Passed guest observation without writes')


def main():
    with sync_playwright() as pw:
        http = pw.request.new_context()
        mark('Read current test version')
        res = http.get(SITE+'/deploy-version.txt?deploy='+SHA, max_redirects=0)
        assert res.status == 200 and res.text().strip() == SHA
        print('test release', SHA)
        mark('Discover a public exterior in ordinary test')
        focus, camp = yard(http)
        assert http.get(API+'/v1/world/activity?scope=personal', max_redirects=0).status in (401,403)
        browser = pw.chromium.launch(executable_path=shutil.which('google-chrome'),headless=True)
        for width in (390,320,1280):
            mark('Check guest UI '+str(width))
            run(browser,width,focus,camp)
        mark('Focus each occupied yard without exposing addresses')
        view = read(http, '?view=figures&id='+str(camp))
        yards = sorted(set(row['at'][0] for row in view['figures'] if 'legs' not in row))
        print('occupied yards', len(yards))
        for yard_id in yards[:1]:
            for width in (320,390):
                run(browser,width,yard_id,camp,check_focus=True)
        for yard_id in yards[:3]:
            run(browser,1280,yard_id,camp,check_focus=True)
        browser.close()
        mark('Passed read-only guest check on test')


if __name__ == '__main__':
    try:
        if '--morning' in sys.argv:
            morning()
        else:
            from rolling_guest import verify
            with sync_playwright() as pw:
                verify(pw)
            main()
    except Exception as exc:
        print('Failed stage:',stage, type(exc).__name__, 'line',__import__('traceback').extract_tb(sys.exc_info()[2])[-1].lineno)
        sys.exit(1)
