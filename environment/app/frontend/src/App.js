import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import './App.css';

function formatMoney(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function App() {
  const [people, setPeople] = useState([]);
  const [items, setItems] = useState([]);
  const [bids, setBids] = useState([]);
  const [error, setError] = useState('');

  const [personName, setPersonName] = useState('');

  const [itemTitle, setItemTitle] = useState('');
  const [startingPrice, setStartingPrice] = useState('');
  const [closesAt, setClosesAt] = useState('');
  const [createdBy, setCreatedBy] = useState('');

  const [bidItemId, setBidItemId] = useState('');
  const [bidderId, setBidderId] = useState('');
  const [bidAmount, setBidAmount] = useState('');

  const fetchPeople = useCallback(async () => {
    setPeople(await api.getPeople());
  }, []);
  const fetchItems = useCallback(async () => {
    setItems(await api.getItems());
  }, []);
  const fetchBids = useCallback(async () => {
    setBids(await api.getBids());
  }, []);

  useEffect(() => {
    Promise.all([fetchPeople(), fetchItems(), fetchBids()]).catch((e) => setError(e.message));
  }, [fetchPeople, fetchItems, fetchBids]);

  async function handleAddPerson(e) {
    e.preventDefault();
    setError('');
    const name = personName.trim();
    if (!name) return;
    try {
      await api.createPerson(name);
      setPersonName('');
      await fetchPeople();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddItem(e) {
    e.preventDefault();
    setError('');
    const priceCents = Math.round(parseFloat(startingPrice) * 100);
    if (!itemTitle.trim() || !Number.isFinite(priceCents) || priceCents <= 0 || !closesAt || !createdBy) {
      setError('Fill in a title, a positive starting price, a closing time, and who is listing it.');
      return;
    }
    try {
      await api.createItem({
        title: itemTitle.trim(),
        starting_price_cents: priceCents,
        closes_at: new Date(closesAt).toISOString(),
        created_by: Number(createdBy)
      });
      setItemTitle('');
      setStartingPrice('');
      setClosesAt('');
      await fetchItems();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteItem(id) {
    setError('');
    try {
      await api.deleteItem(id);
      await fetchItems();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePlaceBid(e) {
    e.preventDefault();
    setError('');
    const amountCents = Math.round(parseFloat(bidAmount) * 100);
    if (!bidItemId || !bidderId || !Number.isFinite(amountCents) || amountCents <= 0) {
      setError('Choose an item, who is bidding, and a positive bid amount.');
      return;
    }
    try {
      await api.placeBid({
        item_id: Number(bidItemId),
        bidder_id: Number(bidderId),
        amount_cents: amountCents
      });
      setBidAmount('');
      // A new bid changes the item's current price and leader, not just
      // the raw bid list, so both views are refreshed together.
      await fetchBids();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCancelBid(id) {
    setError('');
    try {
      await api.cancelBid(id);
      await Promise.all([fetchItems(), fetchBids()]);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="app">
      <header className="app__header">
        <h1>BidWire</h1>
        <p className="app__tagline">List items and bid on them without ties or stale leaders.</p>
      </header>

      {error && (
        <div className="banner banner--error" data-testid="error-banner">
          {error}
        </div>
      )}

      <div className="layout">
        <section className="panel">
          <h2>People</h2>
          <ul className="people-list" data-testid="people-list">
            {people.map((p) => (
              <li key={p.id} data-testid={`person-${p.id}`}>
                {p.name}
              </li>
            ))}
          </ul>
          <form className="inline-form" data-testid="add-person-form" onSubmit={handleAddPerson}>
            <input
              type="text"
              placeholder="Add a person"
              value={personName}
              onChange={(e) => setPersonName(e.target.value)}
              data-testid="person-name-input"
            />
            <button type="submit">Add</button>
          </form>

          <h2>List an item</h2>
          <form className="stacked-form" data-testid="add-item-form" onSubmit={handleAddItem}>
            <label>
              Title
              <input
                type="text"
                value={itemTitle}
                onChange={(e) => setItemTitle(e.target.value)}
                data-testid="item-title-input"
              />
            </label>
            <label>
              Starting price ($)
              <input
                type="number"
                step="0.01"
                min="0"
                value={startingPrice}
                onChange={(e) => setStartingPrice(e.target.value)}
                data-testid="item-price-input"
              />
            </label>
            <label>
              Closes
              <input
                type="datetime-local"
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
                data-testid="item-closes-input"
              />
            </label>
            <label>
              Listed by
              <select value={createdBy} onChange={(e) => setCreatedBy(e.target.value)} data-testid="item-created-by-select">
                <option value="">Choose a person</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit">List item</button>
          </form>

          <h2>Place a bid</h2>
          <form className="inline-form" data-testid="place-bid-form" onSubmit={handlePlaceBid}>
            <select value={bidItemId} onChange={(e) => setBidItemId(e.target.value)} data-testid="bid-item-select">
              <option value="">Item</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
            </select>
            <select value={bidderId} onChange={(e) => setBidderId(e.target.value)} data-testid="bid-person-select">
              <option value="">Bidder</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Amount ($)"
              value={bidAmount}
              onChange={(e) => setBidAmount(e.target.value)}
              data-testid="bid-amount-input"
            />
            <button type="submit">Bid</button>
          </form>
        </section>

        <section className="panel">
          <h2>Items</h2>
          <ul className="items-list" data-testid="items-list">
            {items.map((item) => {
              const leader = people.find((p) => p.id === item.leader_id);
              return (
                <li key={item.id} className="item-card" data-testid={`item-${item.id}`}>
                  <div className="item-card__row">
                    <span className="item-card__title">{item.title}</span>
                    <span className="item-card__price" data-testid={`item-price-${item.id}`}>
                      {formatMoney(item.current_bid_cents)}
                    </span>
                  </div>
                  <div className="item-card__meta">
                    {leader ? `leading: ${leader.name}` : 'no bids yet'}
                    <button type="button" onClick={() => handleDeleteItem(item.id)} data-testid={`delete-item-${item.id}`}>
                      Remove
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <h2>Bid history</h2>
          <ul className="bid-list" data-testid="bid-list">
            {bids
              .slice()
              .reverse()
              .map((bid) => {
                const item = items.find((i) => i.id === bid.item_id);
                const bidder = people.find((p) => p.id === bid.bidder_id);
                return (
                  <li
                    key={bid.id}
                    className={`bid-item${bid.cancelled ? ' bid-item--cancelled' : ''}`}
                    data-testid={`bid-item-${bid.id}`}
                  >
                    <div className="bid-item__row">
                      <span>{item ? item.title : 'unknown item'}</span>
                      <span className="bid-item__amount">{formatMoney(bid.amount_cents)}</span>
                    </div>
                    <div className="bid-item__meta">
                      by {bidder ? bidder.name : 'someone removed'}
                      {bid.cancelled ? (
                        <span data-testid={`cancelled-tag-${bid.id}`}> (retracted)</span>
                      ) : (
                        <button type="button" onClick={() => handleCancelBid(bid.id)} data-testid={`cancel-bid-${bid.id}`}>
                          Retract
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
          </ul>
        </section>
      </div>
    </div>
  );
}
