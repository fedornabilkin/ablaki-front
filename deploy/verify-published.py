"""One production release, public reads only. Print neither documents nor browser data."""
import hashlib
import json
import re
import shutil
import sys
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

SITE = 'https://ablakin.ru'
API = 'https://api.ablakin.ru'
OLD = '806ce0644655de73fb1f4ef9cc8243a9c1c71265'
NEW = '18040467754b8859e0e6b0d25b58bd491d2b0fcc'
QA = 'utm_source=release_qa&utm_medium=synthetic&utm_campaign=smoke&utm_content=guest_check'
TAGS = parse_qs(QA)
BOARD = '#atlas.spectator .pan-map'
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
    value = get(http, SITE + '/deploy-version.txt?deploy=' + NEW).text().strip()
    assert value in (OLD, NEW)
    return value


def entry(http, sha):
    html = get(http, SITE+'/?deploy='+sha).text()
    script = re.search(r'src="(/assets/index-[a-zA-Z0-9_-]+[.]js)"', html)
    assert script
    path = script.group(1)
    return path, hashlib.sha256(get(http, SITE+path).body()).digest()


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
        if not req.url.startswith((SITE+'/', API+'/')):
            route.abort()
        elif req.method not in ('GET', 'OPTIONS') or 'authorization' in req.headers:
            errors.append('non-guest request blocked')
            route.abort()
        elif '/world/markets/' in req.url or '/AtlasMarketDialog-' in req.url:
            errors.append('unexpected guest trade request')
            route.abort()
        elif '/world/atlas?id=-' in req.url:
            errors.append('visual key sent to API')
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



def geography(http):
    mark('Check real camps and descendants via public geography only')
    market_id = None
    queue, sites, seen = [''], [], set()

    def read(query):
        res = get(http, API + '/v1/world/atlas' + query)
        assert 'no-store' in res.headers.get('cache-control', '')
        data = res.json()
        assert not data.get('exteriors')
        assert set(data) <= {'path', 'items', 'terrain', 'cells'}
        assert all(set(cell) == {'x','y','state'} for cell in data['cells'])
        for row in data['path'] + data['items']:
            assert set(row) == {'id', 'type', 'label', 'status', 'coordinates', 'map', 'footprint',
                                'plot_kind', 'map_kind', 'presence_count', 'working'}
            assert row['id'] > 0 and row['status'] != 'archived'
        return data

    while queue and len(seen) < 12:
        query = queue.pop(0)
        if query in seen:
            continue
        seen.add(query)
        data = read(query)
        queue[:0] = ['?id=' + str(child['id'])
                     for kind in ('COUNTRY', 'REGION', 'SETTLEMENT')
                     for child in data['items'] if child['type'] == kind]
        if data['path'][-1]['type'] != 'SETTLEMENT':
            continue
        for row in data['items']:
            if row['map_kind'] == 'market':
                market_id = row['id']
            if row['plot_kind'] != 'campsite' or len(sites) >= 4:
                continue
            camp = read('?id=' + str(row['id']))
            assert [entry['id'] for entry in camp['path']] == [entry['id'] for entry in data['path']] + [row['id']]
            expected = {child['id'] for child in camp['items']}
            if expected:
                inner = read('?id=' + str(min(expected)))
                assert inner['path'][-2]['id'] == row['id'] and inner['path'][-1]['id'] == min(expected)
            sites.append((row['id'], expected))
    print('Coverage pages', len(seen), 'camps', len(sites), 'children', sum(len(ids) for _, ids in sites))
    assert sites
    if market_id:
        denial = http.get(API + '/v1/world/markets/' + str(market_id), max_redirects=0)
        print('Guest market inventory HTTP', denial.status)
        assert denial.status in (401, 403)
        goods = get(http, API + '/v1/world/atlas?view=stalls&id=' + str(market_id)).json()
        assert set(goods) == {'items', 'categories'}
        assert all(set(i) == {'category', 'item_code', 'name', 'quantity'} for i in goods['items'])
        print('Public market projection verified, rows', len(goods['items']))
    assert http.get(API + '/v1/world/ground', max_redirects=0).status in (401, 403)
    print('Personal discard preview unavailable to guest')
    rejected = http.get(API + '/v1/world/storage/tool-repairs?node_id=1', max_redirects=0)
    assert rejected.status in (401, 403)
    print('Guest tool list denied', rejected.status)
    return sites, market_id


def check_layout(p, board):
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    for offset in (0, 40, 166, 0):
        p.evaluate('y => scrollTo(0,y)', offset)
        p.wait_for_timeout(420)
        top = p.locator('.site-header').bounding_box()
        trail = p.locator('#atlas .trail').bounding_box()
        toolbar = p.locator('#atlas .toolbar').bounding_box()
        box = board.bounding_box()
        bar = p.locator('.mobile-nav').bounding_box()
        assert toolbar['y'] >= top['height'] - 1
        if not offset:
            assert abs(trail['y'] - top['height']) < 6 and abs(trail['y'] + trail['height'] - toolbar['y']) < 3
        else:
            assert abs(toolbar['y'] - top['height']) < 2
        assert abs(box['y'] - toolbar['y'] - toolbar['height']) < 3
        assert box['y'] + box['height'] <= (bar['y'] if bar else p.viewport_size['height']) + 1
    print('Layout header, trail, toolbar and map', *[round(el['height']) for el in (top,trail,toolbar,box)])


def check_site(p, board, site):
    mark('Open camp and inspect actual landmarks')
    camp, expected = site
    p.goto(SITE + '/?atlas=' + str(camp) + '&' + QA, wait_until='domcontentloaded')
    board.wait_for()
    p.wait_for_timeout(1050)
    check_layout(p, board)
    assert campaign(p.url)['atlas'] == [str(camp)]
    assert not p.locator('#atlas .dock,#atlas .storage-trigger,#atlas .budget,#atlas .fa-lock').count()
    objects = p.locator('.landmark[data-node-id][tabindex="0"]')
    ids = objects.evaluate_all('els => els.map(e => Number(e.dataset.nodeId))')
    print('Expected, matched on camp, all in viewport',len(expected),len(set(ids) & expected),len(ids))
    assert expected <= set(ids) and all(i > 0 for i in ids)
    posts = p.locator('#atlas .signs > use.waypost')
    print('Guest wooden wayposts', posts.count())
    assert posts.evaluate_all('''els=>els.every(e=>e.getAttribute('href').endsWith('-waypost') &&
        e.parentElement.getAttribute('aria-hidden')==='true' && getComputedStyle(e).pointerEvents==='none')''')
    assert not p.locator('#atlas .dock-caption, #atlas .dock-actions').count()
    if expected:
        child = min(expected)
        p.locator('.landmark[data-node-id="' + str(child) + '"][tabindex="0"]').first.focus()
        p.keyboard.press('Space')
        p.wait_for_timeout(450)
        assert p.locator('.landmark[aria-pressed=true][data-node-id="' + str(child) + '"]').count()
        assert p.locator('.sprite-label.active').count()
        assert not p.locator('#atlas .dock, #atlas .dock-caption, #atlas .dock-actions').count()
        print('Guest landmark selected with a caption only')
        p.keyboard.press('Enter')
        p.wait_for_function("id => new URL(location.href).searchParams.get('atlas') === id",arg=str(child))
        p.wait_for_timeout(1100)
        board.wait_for()
        assert campaign(p.url)['atlas'] == [str(child)]
        assert not p.locator('#atlas .dock,#atlas .storage-trigger,#atlas .budget,#atlas .fa-lock').count()
        mark('Opened real inner map')


def check_market(p, board, market_id):
    mark('Verify lazy market bundle outside guest session')
    resources = p.evaluate("performance.getEntriesByType('resource').map(r=>r.name)")
    atlas = next(u for u in resources if re.fullmatch(re.escape(SITE) + r'/assets/WorldAtlas-[\w-]+\.js', u))
    source = get(p.request, atlas).body().decode('utf-8')
    assert 'dock-caption' in source and 'dock-actions' in source
    scene = re.search(r'WorldBuildTile-[\w-]+\.js', source)
    code = source if 'waypost' in source else get(p.request, SITE + '/assets/' + scene.group()).body().decode('utf-8')
    assert 'waypost' in code
    print('Atlas selection and wooden waypost assets verified')
    assert all(s in source for s in ('Починить инструмент','Выбрать грядку','Работать на грядке'))
    for part, proof in [('ToolService', 'Ремонт инструмента'), ('WorldMiningPanel', 'abandon_work_id'),
                        ('WorldCultivationPanel', 'Вскопать'), ('WorldRepairPanel', 'repairMaterials'),
                        ('WorkOffer', 'За урожай')]:
        asset = re.search(part + r'-[\w-]+\.js',source).group()
        assert proof in get(p.request, SITE + '/assets/' + asset).body().decode('utf-8')
    print('Work, harvesting, hiring and both repairs verified in published chunks')
    name = re.search(r'AtlasMarketDialog-[\w-]+\.js', source).group()
    trade = get(p.request, SITE + '/assets/' + name).body().decode('utf-8')
    assert all(s in trade for s in ('atlas-market-dialog', 'Спишется', 'Поступит'))
    assert all(s in trade for s in ('На выкуп', 'Доступный бюджет', 'Состав суммы', 'market-funds', 'Куплено', 'Продано'))
    assert 'purse' not in trade
    print('Compact market asset verified', name)
    if not market_id:
        print('No public market in sample')
        return
    mark('Open market map as guest')
    p.goto(SITE + '/?atlas=' + str(market_id) + '&' + QA, wait_until='domcontentloaded')
    board.wait_for()
    p.wait_for_timeout(1350)
    assert campaign(p.url)['atlas'] == [str(market_id)]
    assert not p.locator('#atlas .dock, [aria-label="Открыть рынок"], .atlas-market-dialog').count()
    mark('Check category selection and read-only public goods')
    booths = p.locator('.forum-pin[aria-label="Алхимия"]')
    booths.first.press('Enter')
    p.locator('.stand').wait_for()
    p.wait_for_function("!document.querySelector('.stand')?.textContent.includes('Проверяем')")
    text = p.locator('.stand').inner_text()
    assert 'Алхимия' in text and 'Не удалось' not in text and 'Cr' not in text
    assert not p.locator('#atlas .dock, [aria-label="Открыть рынок"], .atlas-market-dialog').count()
    print('Guest has no trade controls inside market, visible stalls', p.locator('.forum-pin').count())


def test_page(browser, width, site, market_id):
    mark('Guest home ' + str(width))
    p, verify = home(browser, width)
    board = p.locator(BOARD)
    board.wait_for()
    check_layout(p, board)
    mark('Pan by keyboard and check campaign')
    board.focus()
    p.keyboard.press('ArrowRight')
    p.wait_for_function("Number(new URL(location.href).searchParams.get('camera')?.split(',')[0]) > 0")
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
    prev_y = campaign(p.url).get('camera', ['0,0,1'])[0].split(',')[1]
    p.keyboard.press('ArrowDown')
    p.wait_for_function("y => Number(new URL(location.href).searchParams.get('camera')?.split(',')[1]) > Number(y)", arg=prev_y)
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
    check_site(p, board, site)
    assert not p.locator('[aria-label="Открыть рынок"], .atlas-market-dialog').count()
    if width == 390:
        check_market(p, board, market_id)
    verify()
    p.close()
    print('PASS', width, 'map link tested', bool(hrefs))


def run(pw):
    http = pw.request.new_context()
    print("Initial release", version(http))
    check_contract(http)
    sites, market_id = geography(http)
    with pw.chromium.launch(executable_path=shutil.which('google-chrome'), headless=True) as browser:
        if version(http) == OLD:
            mark('Opening previous client against the newly deployed backend')
            prior_asset, digest = entry(http, OLD)
            old, check = home(browser, 390)
            mark('Old tab ready, waiting for new production bundle')
            for _ in range(32):
                old.wait_for_timeout(15000)
                if version(http) == NEW:
                    break
            assert version(http) == NEW
            mark('Verify new entry and retained previous JS')
            new_asset, _ = entry(http, NEW)
            assert prior_asset != new_asset
            assert hashlib.sha256(get(http, SITE+prior_asset).body()).digest() == digest
            mark('Old JS unchanged, new entry available')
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
        for i, width in enumerate((390, 320, 1280)):
            try:
                test_page(browser, width, sites[i % len(sites)], market_id)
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
