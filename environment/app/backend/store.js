// In-memory data store for BidWire.
// Kept intentionally simple (no external DB) since the app only needs to
// survive a single server process lifetime for this exercise.

let people = [];
let items = [];
let bids = [];
let nextPersonId = 1;
let nextItemId = 1;
let nextBidId = 1;

function reset() {
  people = [];
  items = [];
  bids = [];
  nextPersonId = 1;
  nextItemId = 1;
  nextBidId = 1;
}

function listPeople() {
  return people.slice();
}

function findPerson(id) {
  return people.find((p) => p.id === id) || null;
}

function createPerson(name) {
  const person = { id: nextPersonId++, name };
  people.push(person);
  return person;
}

function listItems() {
  return items.slice();
}

function findItem(id) {
  return items.find((i) => i.id === id) || null;
}

function createItem({ title, startingPriceCents, closesAt, createdBy }) {
  const item = {
    id: nextItemId++,
    title,
    starting_price_cents: startingPriceCents,
    closes_at: closesAt,
    created_by: createdBy,
    created_at: new Date().toISOString()
  };
  items.push(item);
  return item;
}

/**
 * Remove an item entirely. Existing bids for it are left as historical
 * records; this only affects whether the item can still receive new bids.
 *
 * Returns true if an item was found and removed, false otherwise.
 */
function deleteItem(id) {
  const index = items.findIndex((i) => i.id === id);
  if (index === -1) {
    return false;
  }
  items.splice(index, 1);
  return true;
}

function listBids() {
  return bids.slice();
}

function findBid(id) {
  return bids.find((b) => b.id === id) || null;
}

function bidsForItem(itemId) {
  return bids.filter((b) => b.item_id === itemId);
}

/**
 * The current leading bid for an item: the highest non-cancelled bid, or
 * null if there are none. Cancelled bids are excluded -- a retracted bid
 * must never continue to hold the lead.
 */
function currentLeader(itemId) {
  const active = bidsForItem(itemId);
  if (active.length === 0) {
    return null;
  }
  return active.reduce((best, b) => (b.amount_cents > best.amount_cents ? b : best));
}

const BID_TOO_LOW = 'bid_too_low';
const AUCTION_CLOSED = 'auction_closed';

/**
 * Place a bid on `itemId`. To be accepted, the bid must:
 *  - be placed before the item's closing time (an auction that has already
 *    closed accepts no further bids, no matter how high);
 *  - strictly exceed the current leading bid (or the item's starting
 *    price, if there is no leading bid yet) -- merely matching the
 *    current high does not make you the new leader.
 *
 * Throws an Error with `.code` set to AUCTION_CLOSED or BID_TOO_LOW if the
 * bid is rejected; otherwise returns the created bid.
 */
function placeBid({ itemId, bidderId, amountCents }) {
  const item = findItem(itemId);
  if (new Date(item.closes_at).getTime() <= Date.now()) {
    const err = new Error('this auction has already closed');
    err.code = AUCTION_CLOSED;
    throw err;
  }

  const leader = currentLeader(itemId);
  const floor = leader ? leader.amount_cents : item.starting_price_cents - 1;
  if (amountCents < floor) {
    const err = new Error('your bid must exceed the current highest bid');
    err.code = BID_TOO_LOW;
    throw err;
  }

  const bid = {
    id: nextBidId++,
    item_id: itemId,
    bidder_id: bidderId,
    amount_cents: amountCents,
    cancelled: false,
    created_at: new Date().toISOString()
  };
  bids.push(bid);
  return bid;
}

/**
 * Retract a bid. Returns the updated bid, or null if no bid with that id
 * exists.
 */
function cancelBid(id) {
  const bid = findBid(id);
  if (!bid) {
    return null;
  }
  bid.cancelled = true;
  return bid;
}

module.exports = {
  reset,
  listPeople,
  findPerson,
  createPerson,
  listItems,
  findItem,
  createItem,
  deleteItem,
  listBids,
  findBid,
  bidsForItem,
  currentLeader,
  placeBid,
  cancelBid,
  BID_TOO_LOW,
  AUCTION_CLOSED
};
