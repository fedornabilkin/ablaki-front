"""One test release, public reads only. Print neither documents nor browser data."""
import json
import shutil
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

SITE = 'http://94.250.251.94:3181'
API = 'http://94.250.251.94:3180'
OLD = '85cab5cd697f83aa8aeb7faa82d4e2af09d17efe'
NEW = '61d949692e145a8d86d20223bbfdb3a98d80a695'
QA = 'utm_source=telegram&utm_medium=social&utm_campaign=ablakin_world&utm_content=qa_guest_map'
TAGS = parse_qs(QA)
BOARD = 'main.spectator .pan-map'
stage = 'start'


def mark(name):
    global stage
    stage = name
    print(name)


def get(http, url):
    res = http.get(url, timeout=12000, max_redirects=0, headers={'Cache-Control': 'no-cache'})
    assert res.status == 200
    return res


def version(http):
    value = get(http, SITE + '/deploy-version.txt').text().strip()
    assert value in (OLD, NEW)
    return value


def campaign(url):
    q = parse_qs(urlsplit(url).query)
    assert all(q.get(key) == value for key, value in TAGS.items())
    return q


def check_contract(http):
    mark('Test public atlas and both chronicle contracts')
    root = get(http, API + '/v1/world/atlas')
    assert 'no-store' in root.headers.get('cache-control', '')
    data = root.json()
    assert data['path'][0]['type'] == 'WORLD'
    for item in data['path'] + data['items']:
        assert not set(item) & {'budget', 'inventory', 'owner_id', 'actions', 'permissions', 'balance'}
    for path in ('atlas/chronicle', 'chronicle'):
        response = get(http, API + '/v1/world/' + path)
        assert 'no-store' in response.headers.get('cache-control', '')
        for row in response.json()['items']:
            assert row['node_id'] == (row.get('map_node_id') or row['world_id'])
    mark('Guest has no personal chronicle')
    denial = http.get(API + '/v1/world/activity?scope=personal', max_redirects=0)
    assert denial.status in (401, 403)


def home(browser, width):
    page = browser.new_page(viewport={'width': width, 'height': 840}, has_touch=width < 640,
                            is_mobile=width < 640, service_workers='block')
    page.set_default_timeout(14000)
    errors, ready, channels = [], [], []

    def gate(route):
        req = route.request
        if req.method not in ('GET', 'OPTIONS') or 'authorization' in req.headers:
            errors.append('non-guest request blocked')
            route.abort()
        elif not req.url.startswith((SITE + '/', API + '/')):
            route.abort()
        else:
            route.continue_()

    def watch(ws):
        def sent(raw):
            packet = json.loads(raw)
            if packet['op'] == 'sub':
                channels.append(packet['channel'])
            elif packet['op'] not in ('guest', 'unsub'):
                errors.append('unexpected WS operation')

        def received(raw):
            packet = json.loads(raw)
            if packet.get('ready'):
                ready.append(packet.get('public_chronicle'))

        ws.on('framesent', sent)
        ws.on('framereceived', received)

    page.route('**/*', gate)
    page.on('websocket', watch)
    page.on('pageerror', lambda _: errors.append('page error'))
    page.goto(SITE + '/?' + QA, wait_until='domcontentloaded')
    page.locator('.world-activity').first.wait_for()
    for _ in range(50):
        if ready and 'chronicle' in channels:
            break
        page.wait_for_timeout(200)

    def verify():
        print('WS v2', ready == [2] * len(ready) and bool(ready), 'chronicle', 'chronicle' in channels,
              'unexpected operations or page errors', len(errors))
        assert ready and all(v == 2 for v in ready)
        assert 'chronicle' in channels and set(channels) <= {'online', 'chronicle'}
        assert not errors

    verify()
    return page, verify


def test_page(browser, width):
    mark('Guest home ' + str(width))
    p, verify = home(browser, width)
    board = p.locator(BOARD)
    board.wait_for()
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    mark('Pan by keyboard and check campaign')
    board.focus()
    p.keyboard.press('ArrowRight')
    p.wait_for_function("new URL(location.href).searchParams.has('camera')")
    p.wait_for_timeout(650)
    initial = campaign(p.url)
    links = p.locator('a.event-map')
    hrefs = links.evaluate_all('els => els.map(e => e.href)')
    mark('Check map links without copying prior focus')
    for href in hrefs:
        assert set(campaign(href)) == set(TAGS) | {'atlas'} and urlsplit(href).fragment == 'atlas'
    if hrefs:
        index = next((i for i, href in enumerate(hrefs) if campaign(href)['atlas'] != initial['atlas']), 0)
        link = links.nth(index)
        target = campaign(hrefs[index])['atlas']
        at_tap = campaign(p.url)
        print('Same before tap', at_tap == initial)
        history = []
        def changed(frame):
            q = parse_qs(urlsplit(frame.url).query)
            history.append((q.get('atlas') == initial.get('atlas'), q.get('camera') == initial.get('camera'),
                            q.get('camera') is not None, all(q.get(k) == v for k,v in TAGS.items())))
        p.on('framenavigated', changed)
        mark('Follow chronicle link')
        if width < 640:
            link.tap()
        else:
            link.click()
        p.wait_for_function("location.hash === '#atlas'")
        p.wait_for_timeout(1550)
        board.wait_for()
        assert campaign(p.url)['atlas'] == target
        previous = campaign(p.evaluate('history.state.back'))
        print('History has same map and camera before reload', previous == initial, 'includes previous camera', 'camera' in previous)
        print('Flags after tap - same atlas, same focus, has camera, tagged', history[-8:])
        history.clear()
    else:
        mark('No mappable stories on this snapshot, link scenario skipped')
    mark('Change camera and reload')
    board.focus()
    p.keyboard.press('ArrowDown')
    p.wait_for_timeout(850)
    current = campaign(p.url)
    assert 'camera' in current
    p.reload(wait_until='domcontentloaded')
    board.wait_for()
    p.wait_for_timeout(1150)
    assert campaign(p.url) == current
    if hrefs:
        mark('Back to previous camera')
        p.go_back()
        board.wait_for()
        p.wait_for_timeout(1150)
        back = campaign(p.url)
        print('Previous entry restored', back == previous, 'same map', back.get('atlas') == initial.get('atlas'),
              'same camera', back.get('camera') == initial.get('camera'), 'exact match', back == initial)
        if back != initial:
            p.wait_for_timeout(1800)
            back = campaign(p.url)
            print('After settling', back == initial, 'same map', back.get('atlas') == initial.get('atlas'),
                  'same camera', back.get('camera') == initial.get('camera'))
            if 'camera' in back and 'camera' in initial:
                start = list(map(float, initial['camera'][0].split(',')))
                end = list(map(float, back['camera'][0].split(',')))
                print('Displacement within one scene unit', max(abs(a-b) for a,b in zip(start[:2],end[:2])) <= 1,
                      'equal zoom', start[2] == end[2])
        print('Flags after reload and back', history[-8:])
        print('Initial had focus offset', initial.get('camera') != ['0,0,1'], 'back at default',back.get('camera') == ['0,0,1'])
        print('Header and layout', p.evaluate('[innerWidth,innerHeight,document.documentElement.scrollWidth]'))
        assert back == initial
    verify()
    p.close()
    print('PASS', width, 'map link tested', bool(hrefs))


def run(pw):
    http = pw.request.new_context()
    check_contract(http)
    with pw.chromium.launch(executable_path=shutil.which('google-chrome'), headless=True) as browser:
        if version(http) == OLD:
            mark('Opening previous frontend against new HTTP/WS')
            old, check = home(browser, 390)
            mark('Old tab ready, waiting for new test bundle')
            for _ in range(54):
                old.wait_for_timeout(15000)
                if version(http) == NEW:
                    break
            assert version(http) == NEW
            mark('Check previous tab still renders before reload')
            assert old.locator('.world-activity').first.is_visible()
            check()
            mark('Open a public route from the old tab, then return')
            old.locator('.discussions a[href="/forum"]').first.click()
            old.wait_for_url(SITE + '/forum')
            old.go_back()
            old.locator('.world-activity').first.wait_for()
            check()
            old.reload(wait_until='domcontentloaded')
            old.locator(BOARD).wait_for()
            old.close()
        else:
            mark('Already published, old tab check skipped')
        failures = []
        for width in (390, 320, 320):
            try:
                test_page(browser, width)
            except Exception as error:
                failures.append(width)
                print('FAILED', width, stage, type(error).__name__, __import__('traceback').extract_tb(error.__traceback__)[-1].lineno)
        assert not failures
        assert version(http) == NEW
        print('Verified frontend', NEW)


if __name__ == '__main__':
    try:
        with sync_playwright() as playwright:
            run(playwright)
    except Exception as exc:
        print('FAILED', stage, type(exc).__name__, 'line', __import__('traceback').extract_tb(exc.__traceback__)[-1].lineno)
        sys.exit(1)
