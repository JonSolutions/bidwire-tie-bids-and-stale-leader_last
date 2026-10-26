const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const BACKEND = process.env.BACKEND_URL || 'http://localhost:5000';

const FIXTURE_PATH = '/logs/verifier/fixture.json';

const ARTIFACTS = process.env.ARTIFACTS_DIR || '/logs/artifacts';
try {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
} catch (e) {
  void e;
}

async function snap(page, name) {
  try {
    if (page && !page.isClosed()) {
      await page.screenshot({ path: path.join(ARTIFACTS, name), fullPage: true });
    }
  } catch (e) {
    void e;
  }
}

function writeJson(name, data) {
  try {
    fs.writeFileSync(path.join(ARTIFACTS, name), JSON.stringify(data, null, 2));
  } catch (e) {
    void e;
  }
}

function readFixture() {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));
}

function uniqueId(tag) {
  return `qa.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
}

function futureIso(ms) {
  return new Date(Date.now() + ms).toISOString();
}

async function createItem(request, title, startingPriceCents, createdBy) {
  const resp = await request.post(`${BACKEND}/api/items`, {
    data: {
      title,
      starting_price_cents: startingPriceCents,
      closes_at: futureIso(3600000),
      created_by: createdBy
    }
  });
  expect(resp.ok(), `creating item "${title}" should succeed`).toBeTruthy();
  return resp.json();
}

test('[F2P][D1] a bid that only matches the current highest bid is rejected, not accepted', async ({ request }) => {
  const fixture = readFixture();
  const [alice, bob] = fixture.people;
  const item = await createItem(request, uniqueId('lamp-d1'), 1000, alice.id);

  const firstBid = await request.post(`${BACKEND}/api/bids`, {
    data: { item_id: item.id, bidder_id: alice.id, amount_cents: 1001 }
  });
  expect(firstBid.ok(), 'the first bid should succeed').toBeTruthy();
  writeJson('d1_first_bid.json', await firstBid.json());

  const tyingBid = await request.post(`${BACKEND}/api/bids`, {
    data: { item_id: item.id, bidder_id: bob.id, amount_cents: 1001 }
  });
  writeJson('d1_tying_bid_status.json', { status: tyingBid.status() });

  expect(
    tyingBid.ok(),
    'a bid that only ties the current highest bid must be rejected -- it has to genuinely exceed it'
  ).toBeFalsy();
});

test('[P2P] a bid that genuinely exceeds the current highest bid is still accepted', async ({ request }) => {
  const fixture = readFixture();
  const [alice, bob] = fixture.people;
  const item = await createItem(request, uniqueId('lamp-d1b'), 1000, alice.id);

  await request.post(`${BACKEND}/api/bids`, {
    data: { item_id: item.id, bidder_id: alice.id, amount_cents: 1001 }
  });

  const higherBid = await request.post(`${BACKEND}/api/bids`, {
    data: { item_id: item.id, bidder_id: bob.id, amount_cents: 1050 }
  });
  writeJson('d1b_higher_bid_status.json', { status: higherBid.status() });

  expect(higherBid.ok(), 'a bid that genuinely exceeds the current highest bid must still be accepted').toBeTruthy();
});

test('[F2P][D2] retracting the leading bid hands the lead back to the next active bid', async ({ request }) => {
  const fixture = readFixture();
  const [alice, bob] = fixture.people;
  const item = await createItem(request, uniqueId('lamp-d2'), 1000, alice.id);

  const bobBid = await request.post(`${BACKEND}/api/bids`, {
    data: { item_id: item.id, bidder_id: bob.id, amount_cents: 1001 }
  });
  const bobBidJson = await bobBid.json();

  const aliceBid = await request.post(`${BACKEND}/api/bids`, {
    data: { item_id: item.id, bidder_id: alice.id, amount_cents: 1050 }
  });
  const aliceBidJson = await aliceBid.json();

  const cancelResp = await request.post(`${BACKEND}/api/bids/${aliceBidJson.id}/cancel`);
  expect(cancelResp.ok(), 'retracting the leading bid should succeed').toBeTruthy();

  const itemsAfter = await (await request.get(`${BACKEND}/api/items`)).json();
  const itemAfter = itemsAfter.find((i) => i.id === item.id);
  writeJson('d2_item_after_cancel.json', itemAfter);

  expect(
    itemAfter.leader_id,
    'once the leading bid is retracted, the lead must pass to the next active bid, not stay with the retracted one'
  ).toBe(bob.id);
  expect(itemAfter.current_bid_cents, 'the displayed price must reflect the new active leader\'s amount').toBe(
    bobBidJson.amount_cents
  );
});

test('[F2P][D2] retracting the only bid on an item leaves it with no leader at all', async ({ request }) => {
  const fixture = readFixture();
  const [alice] = fixture.people;
  const item = await createItem(request, uniqueId('lamp-d2b'), 500, alice.id);

  const onlyBid = await request.post(`${BACKEND}/api/bids`, {
    data: { item_id: item.id, bidder_id: alice.id, amount_cents: 600 }
  });
  const onlyBidJson = await onlyBid.json();

  await request.post(`${BACKEND}/api/bids/${onlyBidJson.id}/cancel`);

  const itemsAfter = await (await request.get(`${BACKEND}/api/items`)).json();
  const itemAfter = itemsAfter.find((i) => i.id === item.id);
  writeJson('d2b_item_after_cancel.json', itemAfter);

  expect(
    itemAfter.leader_id,
    'retracting the only bid on an item must leave it with no leader'
  ).toBeNull();
});

test('[F2P][D3] placing a bid updates the item\'s displayed price without a page reload', async ({ page, request }) => {
  const fixture = readFixture();
  const [alice, bob] = fixture.people;
  const item = await createItem(request, uniqueId('lamp-d3'), 1000, alice.id);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  const priceLocator = page.getByTestId(`item-price-${item.id}`);
  await expect(priceLocator).toBeVisible();
  const beforeText = await priceLocator.innerText();

  await page.getByTestId('bid-item-select').selectOption(String(item.id));
  await page.getByTestId('bid-person-select').selectOption(String(bob.id));
  await page.getByTestId('bid-amount-input').fill('11.00');
  await page.getByTestId('place-bid-form').locator('button[type="submit"]').click();

  await expect(
    priceLocator,
    'the item\'s displayed price must update immediately after a bid is placed, without needing a page reload'
  ).not.toHaveText(beforeText, { timeout: 8000, useInnerText: true });
});

test('[F2P][D4] removing a listing actually removes it from the item list', async ({ request }) => {
  const fixture = readFixture();
  const [alice] = fixture.people;
  const item = await createItem(request, uniqueId('lamp-d4'), 500, alice.id);

  const deleteResp = await request.delete(`${BACKEND}/api/items/${item.id}`);
  expect(deleteResp.ok(), 'removing a listing that exists should succeed, not fail').toBeTruthy();

  const itemsAfter = await (await request.get(`${BACKEND}/api/items`)).json();
  writeJson('d4_items_after.json', itemsAfter);

  expect(
    itemsAfter.some((i) => i.id === item.id),
    'a removed listing must no longer appear in the item list'
  ).toBe(false);
});

test('[F2P][D5] rapidly double-clicking "List item" only creates the listing once', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const fixture = readFixture();
  const [alice] = fixture.people;

  const uniqueTitle = uniqueId('double-submit');
  const future = new Date(Date.now() + 3600000).toISOString().slice(0, 16);

  await page.getByTestId('item-title-input').fill(uniqueTitle);
  await page.getByTestId('item-price-input').fill('5.00');
  await page.getByTestId('item-closes-input').fill(future);
  await page.getByTestId('item-created-by-select').selectOption(String(alice.id));

  const submitButton = page.getByTestId('add-item-form').locator('button[type="submit"]');
  await expect(submitButton).toBeEnabled();

  // Dispatch two submit clicks back-to-back inside the page's own JS turn,
  // before either handler has had a chance to await anything. Two separate
  // locator.click() calls can get serialized by Playwright's own
  // actionability waiting and land on an already-cleared form after the
  // first submission succeeds, which would pass vacuously either way.
  await page.evaluate(() => {
    const button = document.querySelector('[data-testid="add-item-form"] button[type="submit"]');
    button.click();
    button.click();
  });

  await page.waitForTimeout(1500);

  const itemsResp = await page.request.get(`${BACKEND}/api/items`);
  const items = await itemsResp.json();
  const matching = items.filter((i) => i.title === uniqueTitle);
  writeJson('d5_matching_items.json', matching);

  expect(matching.length, 'a rapid double-click on "List item" must not create the same listing twice').toBe(1);
});

test('[F2P][D6] the current price is visible on the item card, not hidden', async ({ page, request }) => {
  const fixture = readFixture();
  const [alice, bob] = fixture.people;
  const item = await createItem(request, uniqueId('lamp-d6'), 1000, alice.id);

  await request.post(`${BACKEND}/api/bids`, {
    data: { item_id: item.id, bidder_id: bob.id, amount_cents: 1100 }
  });

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const priceLocator = page.getByTestId(`item-price-${item.id}`);
  await expect(priceLocator, 'the price element should be present').toBeAttached();

  // A price hidden via max-height:0 + overflow:hidden still has its text
  // content intact, so a text-content check would pass even when the
  // price is completely invisible. Check the element's actual rendered
  // box height instead.
  const box = await priceLocator.boundingBox();
  writeJson('d6_price_box.json', box);

  expect(
    box && box.height,
    'the current price must actually be visible on screen, not collapsed to zero height'
  ).toBeGreaterThan(0);
});

test('[P2P] adding a new person appears in the people list and the bidder dropdown', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('people-list')).toBeVisible();

  const uniqueName = uniqueId('person');
  await page.getByTestId('person-name-input').fill(uniqueName);
  await page.getByTestId('add-person-form').locator('button[type="submit"]').click();

  await expect(page.getByTestId('people-list'), 'a newly added person should show up in the people list').toContainText(
    uniqueName
  );
  await expect(
    page.getByTestId('bid-person-select'),
    'a newly added person should be selectable as a bidder'
  ).toContainText(uniqueName);
});

test('[P2P] a newly listed item appears with its title and starting price', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const fixture = readFixture();
  const [alice] = fixture.people;

  const uniqueTitle = uniqueId('item');
  const future = new Date(Date.now() + 3600000).toISOString().slice(0, 16);

  await page.getByTestId('item-title-input').fill(uniqueTitle);
  await page.getByTestId('item-price-input').fill('7.50');
  await page.getByTestId('item-closes-input').fill(future);
  await page.getByTestId('item-created-by-select').selectOption(String(alice.id));
  await page.getByTestId('add-item-form').locator('button[type="submit"]').click();

  await expect(page.getByTestId('items-list'), 'the item list should include the new listing\'s title').toContainText(
    uniqueTitle
  );
  await expect(
    page.getByTestId('items-list'),
    'the item list should include the new listing\'s starting price'
  ).toContainText('$7.50');
});
