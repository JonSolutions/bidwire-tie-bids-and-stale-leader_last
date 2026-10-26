const express = require('express');
const cors = require('cors');
const store = require('./store');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/people', (req, res) => {
  res.json(store.listPeople());
});

app.post('/api/people', (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    return res.status(400).json({ error: 'name is required' });
  }
  const person = store.createPerson(name);
  res.status(201).json(person);
});

app.get('/api/items', (req, res) => {
  const items = store.listItems().map((item) => {
    const leader = store.currentLeader(item.id);
    return {
      ...item,
      current_bid_cents: leader ? leader.amount_cents : item.starting_price_cents,
      leader_id: leader ? leader.bidder_id : null
    };
  });
  res.json(items);
});

app.post('/api/items', (req, res) => {
  const { title, starting_price_cents: startingPriceCents, closes_at: closesAt, created_by: createdBy } = req.body;

  const cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle) {
    return res.status(400).json({ error: 'title is required' });
  }
  if (!Number.isInteger(startingPriceCents) || startingPriceCents <= 0) {
    return res.status(400).json({ error: 'starting_price_cents must be a positive integer' });
  }
  if (!Number.isFinite(Date.parse(closesAt))) {
    return res.status(400).json({ error: 'closes_at must be a valid timestamp' });
  }
  if (!store.findPerson(createdBy)) {
    return res.status(400).json({ error: 'created_by must reference an existing person' });
  }

  const item = store.createItem({ title: cleanTitle, startingPriceCents, closesAt, createdBy });
  res.status(201).json(item);
});

app.delete('/api/items/:id', (req, res) => {
  const id = req.params.id;
  const removed = store.deleteItem(id);
  if (!removed) {
    return res.status(404).json({ error: `no item with id ${id}` });
  }
  res.status(200).json({ deleted: true, id });
});

app.get('/api/bids', (req, res) => {
  res.json(store.listBids());
});

app.post('/api/bids', (req, res) => {
  const { item_id: itemId, bidder_id: bidderId, amount_cents: amountCents } = req.body;

  if (!store.findItem(itemId)) {
    return res.status(400).json({ error: 'item_id must reference an existing item' });
  }
  if (!store.findPerson(bidderId)) {
    return res.status(400).json({ error: 'bidder_id must reference an existing person' });
  }
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return res.status(400).json({ error: 'amount_cents must be a positive integer' });
  }

  try {
    const bid = store.placeBid({ itemId, bidderId, amountCents });
    res.status(201).json(bid);
  } catch (err) {
    if (err.code === store.BID_TOO_LOW || err.code === store.AUCTION_CLOSED) {
      return res.status(409).json({ error: err.message, code: err.code });
    }
    throw err;
  }
});

app.post('/api/bids/:id/cancel', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    return res.status(400).json({ error: 'bid id must be an integer' });
  }
  const bid = store.cancelBid(id);
  if (!bid) {
    return res.status(404).json({ error: `no bid with id ${id}` });
  }
  res.status(200).json(bid);
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`BidWire backend listening on port ${PORT}`);
});

module.exports = app;
