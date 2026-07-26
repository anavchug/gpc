import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import './App.css'

type Page = 'home' | 'browse' | 'compare' | 'about'
type Currency = 'USD' | 'AED' | 'EUR' | 'GBP' | 'INR' | 'JPY' | 'KRW'

type Deal = {
  dealID: string
  title: string
  salePrice: string
  normalPrice: string
  thumb: string
  storeID: string
  storeName?: string
  storeUrl?: string
  dealRating: string
  releaseDate: number
  savings?: string
}

type DealLink = {
  dealID: string
  title: string
  storeName: string
  storeUrl?: string
  salePrice: string
  retailPrice?: string
  thumb?: string
  savings?: string
}

type GameSummary = {
  gameID: string
  external: string
  thumb: string
  cheapest: string
  cheapestDealID: string
}

type PriceDetails = {
  title: string
  steamAppID?: string
  thumb: string
  cheapestPriceEver?: {
    price: string
    date: number
  }
  deals: Array<{
    storeName: string
    storeUrl?: string
    storeID: string
    price: string
    retailPrice: string
    savings?: string
    dealID: string
  }>
}

type SortOption = 'DealRating' | 'Savings' | 'Price' | 'Recent' | 'Title' | 'Release' | 'Metacritic'

const currencySymbols: Record<Currency, string> = {
  USD: '$',
  AED: 'AED ',
  EUR: '€',
  GBP: '£',
  INR: '₹',
  JPY: '¥',
  KRW: '₩',
}

const currencies: Currency[] = ['USD', 'AED', 'EUR', 'GBP', 'INR', 'JPY', 'KRW']

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`)
  }

  return response.json() as Promise<T>
}

function getDealUrl(dealID: string) {
  return `https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(dealID)}`
}

function formatPrice(value: string | number, currency: Currency, rates: Partial<Record<Currency, number>>) {
  const amount = Number(value)
  const rate = rates[currency] ?? 1
  const converted = Number.isFinite(amount) ? amount * rate : 0
  const maximumFractionDigits = currency === 'JPY' || currency === 'KRW' ? 0 : 2

  return `${currencySymbols[currency]}${converted.toLocaleString(undefined, {
    minimumFractionDigits: maximumFractionDigits,
    maximumFractionDigits,
  })}`
}

function releaseLabel(timestamp: number) {
  if (!timestamp) return 'N/A'
  return new Date(timestamp * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function App() {
  const [page, setPage] = useState<Page>('home')
  const [currency, setCurrency] = useState<Currency>('USD')
  const [rates, setRates] = useState<Partial<Record<Currency, number>>>({ USD: 1 })
  const [query, setQuery] = useState('')
  const [featuredDeals, setFeaturedDeals] = useState<Deal[]>([])
  const [searchResults, setSearchResults] = useState<GameSummary[]>([])
  const [selectedGame, setSelectedGame] = useState<GameSummary | null>(null)
  const [priceDetails, setPriceDetails] = useState<PriceDetails | null>(null)
  const [pendingDeal, setPendingDeal] = useState<DealLink | null>(null)
  const [browseDeals, setBrowseDeals] = useState<Deal[]>([])
  const [lowerPrice, setLowerPrice] = useState(1)
  const [upperPrice, setUpperPrice] = useState(35)
  const [sortBy, setSortBy] = useState<SortOption>('DealRating')
  const [metacritic, setMetacritic] = useState(0)
  const [steamRating, setSteamRating] = useState(0)
  const [recentOnly, setRecentOnly] = useState(false)
  const [steamworksOnly, setSteamworksOnly] = useState(false)
  const [aaaOnly, setAaaOnly] = useState(false)
  const [browsePage, setBrowsePage] = useState(0)
  const [hasMoreDeals, setHasMoreDeals] = useState(true)
  const [isLoadingDeals, setIsLoadingDeals] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [suggestions, setSuggestions] = useState<GameSummary[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [error, setError] = useState('')
  const isLoadingDealsRef = useRef(false)
  const suggestionCacheRef = useRef<Record<string, GameSummary[]>>({})

  useEffect(() => {
    const loadCurrencyRates = async () => {
      try {
        const data = await fetchJson<{ rates: Record<Currency, number> }>('https://api.exchangerate-api.com/v4/latest/USD')
        setRates({ ...data.rates, USD: data.rates.USD ?? 1 })
      } catch (err) {
        console.error(err)
      }
    }

    void loadCurrencyRates()
  }, [])

  useEffect(() => {
    const loadFeaturedDeals = async () => {
      try {
        const data = await fetchJson<Deal[]>('/api/deals?lowerPrice=0&upperPrice=15&pageNumber=0')
        setFeaturedDeals(data.slice(0, 12))
      } catch (err) {
        console.error(err)
        setError('Featured deals are unavailable right now.')
      }
    }

    void loadFeaturedDeals()
  }, [])

  const loadBrowseDeals = useCallback(
    async (pageToLoad: number, replace = false) => {
      if (isLoadingDealsRef.current) return
      isLoadingDealsRef.current = true
      setIsLoadingDeals(true)
      setError('')

      try {
        const data = await fetchJson<Deal[]>(
          `/api/deals?lowerPrice=${lowerPrice}&upperPrice=${upperPrice}&pageNumber=${pageToLoad}&sortBy=${sortBy}&desc=1&metacritic=${metacritic}&steamRating=${steamRating}&maxAge=${recentOnly ? 168 : ''}&steamworks=${steamworksOnly ? 1 : ''}&AAA=${aaaOnly ? 1 : ''}`,
        )
        setBrowseDeals((current) => (replace ? data.slice(0, 20) : [...current, ...data.slice(0, 20)]))
        setBrowsePage(pageToLoad + 1)
        setHasMoreDeals(data.length > 0)
      } catch (err) {
        console.error(err)
        setError('Browse deals are unavailable right now.')
      } finally {
        isLoadingDealsRef.current = false
        setIsLoadingDeals(false)
      }
    },
    [aaaOnly, lowerPrice, metacritic, recentOnly, sortBy, steamRating, steamworksOnly, upperPrice],
  )

  useEffect(() => {
    if (page !== 'browse') return
    setBrowseDeals([])
    setBrowsePage(0)
    setHasMoreDeals(true)
    void loadBrowseDeals(0, true)
  }, [loadBrowseDeals, page])

  useEffect(() => {
    const cleanQuery = query.trim()
    if (cleanQuery.length < 3 || page !== 'home') {
      setSuggestions([])
      return
    }

    const timeoutId = window.setTimeout(async () => {
      const cacheKey = cleanQuery.toLowerCase()
      const cachedSuggestions = suggestionCacheRef.current[cacheKey]

      if (cachedSuggestions) {
        setSuggestions(cachedSuggestions)
        setShowSuggestions(true)
        return
      }

      try {
        const data = await fetchJson<GameSummary[]>(`/api/search?query=${encodeURIComponent(cleanQuery)}`)
        const nextSuggestions = data.slice(0, 5)
        suggestionCacheRef.current[cacheKey] = nextSuggestions
        setSuggestions(nextSuggestions)
        setShowSuggestions(true)
      } catch (err) {
        console.error(err)
      }
    }, 700)

    return () => window.clearTimeout(timeoutId)
  }, [page, query])

  useEffect(() => {
    if (page !== 'browse') return

    const onScroll = () => {
      const nearBottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - 500
      if (nearBottom && hasMoreDeals && !isLoadingDeals) {
        void loadBrowseDeals(browsePage)
      }
    }

    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [browsePage, hasMoreDeals, isLoadingDeals, loadBrowseDeals, page])

  const bestComparedDeal = useMemo(() => {
    if (!priceDetails?.deals.length) return null
    return [...priceDetails.deals].sort((a, b) => Number(a.price) - Number(b.price))[0]
  }, [priceDetails])

  const navigate = (nextPage: Page) => {
    setPage(nextPage)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const cleanQuery = query.trim()
    if (!cleanQuery) return

    setIsSearching(true)
    setError('')

    try {
      const data = await fetchJson<GameSummary[]>(`/api/search?query=${encodeURIComponent(cleanQuery)}`)
      setSearchResults(data)
      setSuggestions([])
      setShowSuggestions(false)
      setSelectedGame(null)
      setPriceDetails(null)
      navigate('home')
    } catch (err) {
      console.error(err)
      setError('Search is unavailable right now.')
    } finally {
      setIsSearching(false)
    }
  }

  const selectGame = async (game: GameSummary) => {
    setSelectedGame(game)
    setSuggestions([])
    setShowSuggestions(false)
    setError('')
    navigate('compare')

    try {
      const data = await fetchJson<PriceDetails>(`/api/prices?gameId=${game.gameID}`)
      setPriceDetails(data)
    } catch (err) {
      console.error(err)
      setError('Price comparison is unavailable right now.')
    }
  }

  const openDealPreview = (deal: DealLink) => {
    setPendingDeal(deal)
  }

  const changeLowerPrice = (value: number) => {
    setLowerPrice(Math.min(value, upperPrice))
  }

  const changeUpperPrice = (value: number) => {
    setUpperPrice(Math.max(value, lowerPrice))
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" type="button" onClick={() => navigate('home')}>
          <img src="/images/logo.png" alt="" />
          <span>Galaxy Game Savers</span>
        </button>

        <nav className="nav-tabs" aria-label="Primary navigation">
          {(['home', 'browse', 'about'] as Page[]).map((item) => (
            <button className={page === item ? 'active' : ''} key={item} type="button" onClick={() => navigate(item)}>
              {item}
            </button>
          ))}
        </nav>

        {page !== 'about' ? (
          <label className="currency-picker">
            <span>Currency</span>
            <select value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>
              {currencies.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span aria-hidden="true" />
        )}
      </header>

      <main>
        {error ? <p className="app-alert">{error}</p> : null}

        {page === 'home' ? (
          <>
            <section className="home-hero">
              <div className="hero-copy-block">
                <p className="eyebrow">Live PC game deal finder</p>
                <h1>Compare prices before you buy your next game.</h1>
                <p>
                  Search games, compare storefront prices, convert currencies, and open live deal pages from one focused workspace.
                </p>
                <div className="search-shell">
                  <form className="search-bar" onSubmit={handleSearch}>
                    <input
                      value={query}
                      onBlur={() => window.setTimeout(() => setShowSuggestions(false), 120)}
                      onChange={(event) => {
                        setQuery(event.target.value)
                        setShowSuggestions(true)
                      }}
                      onFocus={() => setShowSuggestions(true)}
                      placeholder="Search Elden Ring, Stardew Valley, FIFA..."
                    />
                    <button type="submit">{isSearching ? 'Searching' : 'Search'}</button>
                  </form>
                  {showSuggestions && suggestions.length ? (
                    <div className="suggestions-panel">
                      {suggestions.map((game) => (
                        <button key={game.gameID} type="button" onClick={() => void selectGame(game)}>
                          <img src={game.thumb} alt="" />
                          <span>{game.external}</span>
                          <strong>{formatPrice(game.cheapest, currency, rates)}</strong>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="hero-insight">
                {featuredDeals[0]?.thumb ? <img src={featuredDeals[0].thumb} alt="" /> : null}
                <span>Best live deal</span>
                <strong>{featuredDeals[0] ? formatPrice(featuredDeals[0].salePrice, currency, rates) : 'Loading'}</strong>
                <p>{featuredDeals[0]?.title ?? 'Fetching live prices'}</p>
                {featuredDeals[0] ? (
                  <button
                    type="button"
                    onClick={() =>
                      openDealPreview({
                        dealID: featuredDeals[0].dealID,
                        title: featuredDeals[0].title,
                        storeName: featuredDeals[0].storeName ?? `Store ${featuredDeals[0].storeID}`,
                        storeUrl: featuredDeals[0].storeUrl,
                        salePrice: featuredDeals[0].salePrice,
                        retailPrice: featuredDeals[0].normalPrice,
                        thumb: featuredDeals[0].thumb,
                        savings: featuredDeals[0].savings,
                      })
                    }
                  >
                    View deal
                  </button>
                ) : null}
              </div>
            </section>

            {searchResults.length ? (
              <section className="section-block">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">Search results</p>
                    <h2>Choose a game to compare stores</h2>
                  </div>
                </div>
                <div className="game-grid">
                  {searchResults.map((game) => (
                    <button className="game-card" key={game.gameID} type="button" onClick={() => void selectGame(game)}>
                      <img src={game.thumb} alt="" />
                      <span>{game.external}</span>
                      <strong>From {formatPrice(game.cheapest, currency, rates)}</strong>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="section-block">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">Popular deals</p>
                  <h2>Latest deals under {formatPrice(15, currency, rates)}</h2>
                </div>
                <button className="secondary-action" type="button" onClick={() => navigate('browse')}>
                  Browse all
                </button>
              </div>
              <DealTable deals={featuredDeals} currency={currency} rates={rates} onPreviewDeal={openDealPreview} compact />
            </section>
          </>
        ) : null}

        {page === 'browse' ? (
          <section className="section-block page-block">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Browse deals</p>
                <h1>Filter the live deals feed</h1>
              </div>
            </div>

            <div className="filter-strip">
              <label>
                <span>Sort by</span>
                <select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortOption)}>
                  <option value="DealRating">Best deal rating</option>
                  <option value="Savings">Highest savings</option>
                  <option value="Price">Lowest price</option>
                  <option value="Recent">Most recent</option>
                  <option value="Metacritic">Metacritic score</option>
                  <option value="Release">Release date</option>
                  <option value="Title">Title</option>
                </select>
              </label>
              <label>
                <span>Minimum price: {formatPrice(lowerPrice, currency, rates)}</span>
                <input min="0" max="50" type="range" value={lowerPrice} onChange={(event) => changeLowerPrice(Number(event.target.value))} />
              </label>
              <label>
                <span>Maximum price: {formatPrice(upperPrice, currency, rates)}</span>
                <input min="1" max="50" type="range" value={upperPrice} onChange={(event) => changeUpperPrice(Number(event.target.value))} />
              </label>
              <label>
                <span>Minimum Metacritic: {metacritic || 'Any'}</span>
                <input min="0" max="95" step="5" type="range" value={metacritic} onChange={(event) => setMetacritic(Number(event.target.value))} />
              </label>
              <label>
                <span>Minimum Steam rating: {steamRating || 'Any'}</span>
                <input min="0" max="95" step="5" type="range" value={steamRating} onChange={(event) => setSteamRating(Number(event.target.value))} />
              </label>
            </div>
            <div className="toggle-strip">
              <label>
                <input checked={recentOnly} type="checkbox" onChange={(event) => setRecentOnly(event.target.checked)} />
                New this week
              </label>
              <label>
                <input checked={steamworksOnly} type="checkbox" onChange={(event) => setSteamworksOnly(event.target.checked)} />
                Redeems on Steam
              </label>
              <label>
                <input checked={aaaOnly} type="checkbox" onChange={(event) => setAaaOnly(event.target.checked)} />
                AAA games
              </label>
            </div>

            <DealTable deals={browseDeals} currency={currency} rates={rates} onPreviewDeal={openDealPreview} />
            <div className="load-row">
              <button disabled={isLoadingDeals || !hasMoreDeals} type="button" onClick={() => void loadBrowseDeals(browsePage)}>
                {isLoadingDeals ? 'Loading deals' : hasMoreDeals ? 'Load more' : 'No more deals'}
              </button>
            </div>
          </section>
        ) : null}

        {page === 'compare' ? (
          <section className="section-block page-block">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Price comparison</p>
                <h1>{priceDetails?.title ?? selectedGame?.external ?? 'Search for a game first'}</h1>
              </div>
              <button className="secondary-action" type="button" onClick={() => navigate('home')}>
                Back to search
              </button>
            </div>

            {priceDetails ? (
              <div className="comparison-layout">
                <aside className="comparison-summary">
                  <img src={priceDetails.thumb} alt="" />
                  <span>Best available price</span>
                  <strong>{bestComparedDeal ? formatPrice(bestComparedDeal.price, currency, rates) : 'N/A'}</strong>
                  {priceDetails.cheapestPriceEver ? (
                    <p>
                      Historical low: {formatPrice(priceDetails.cheapestPriceEver.price, currency, rates)} on{' '}
                      {releaseLabel(priceDetails.cheapestPriceEver.date)}
                    </p>
                  ) : null}
                  {bestComparedDeal ? (
                    <button
                      type="button"
                      onClick={() =>
                        openDealPreview({
                          dealID: bestComparedDeal.dealID,
                          title: priceDetails.title,
                          storeName: bestComparedDeal.storeName,
                          storeUrl: bestComparedDeal.storeUrl,
                          salePrice: bestComparedDeal.price,
                          retailPrice: bestComparedDeal.retailPrice,
                          thumb: priceDetails.thumb,
                          savings: bestComparedDeal.savings,
                        })
                      }
                    >
                      Open best deal
                    </button>
                  ) : null}
                </aside>

                <div className="table-card">
                  <table>
                    <thead>
                      <tr>
                        <th>Store</th>
                        <th>Sale price ({currency})</th>
                        <th>Retail ({currency})</th>
                        <th>Savings</th>
                        <th>Link</th>
                      </tr>
                    </thead>
                    <tbody>
                      {priceDetails.deals.map((deal) => (
                        <tr key={deal.dealID}>
                          <td>{deal.storeName}</td>
                          <td>{formatPrice(deal.price, currency, rates)}</td>
                          <td>{formatPrice(deal.retailPrice, currency, rates)}</td>
                          <td>{deal.savings ? `${Math.round(Number(deal.savings))}%` : 'N/A'}</td>
                          <td>
                            <button
                              className="link-button"
                              type="button"
                              onClick={() =>
                                openDealPreview({
                                  dealID: deal.dealID,
                                  title: priceDetails.title,
                                  storeName: deal.storeName,
                                  storeUrl: deal.storeUrl,
                                  salePrice: deal.price,
                                  retailPrice: deal.retailPrice,
                                  thumb: priceDetails.thumb,
                                  savings: deal.savings,
                                })
                              }
                            >
                              View deal
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="empty-state">
                <h2>No comparison selected</h2>
                <p>Search for a title on the home page, then choose a game card to see storefront prices.</p>
              </div>
            )}
          </section>
        ) : null}

        {page === 'about' ? (
          <section className="about-page">
            <img src="/images/about-dashboard.png" alt="" />
            <div>
              <p className="eyebrow">About the project</p>
              <h1>A practical deal comparison app for PC games</h1>
              <p>
                Galaxy Game Savers pulls live pricing data into a focused shopping workflow: discover deals, search by
                title, compare stores, switch currencies, and open deal pages when you are ready to buy.
              </p>
              <div className="feature-list">
                <span>React + TypeScript interface</span>
                <span>Node and Express API layer</span>
                <span>Currency conversion</span>
                <span>Infinite browse loading</span>
              </div>
            </div>
          </section>
        ) : null}
      </main>

      {pendingDeal ? (
        <div className="deal-modal-backdrop" role="presentation" onClick={() => setPendingDeal(null)}>
          <section className="deal-modal" role="dialog" aria-modal="true" aria-labelledby="deal-modal-title" onClick={(event) => event.stopPropagation()}>
            {pendingDeal.thumb ? <img src={pendingDeal.thumb} alt="" /> : null}
            <div>
              <p className="eyebrow">Deal preview</p>
              <h2 id="deal-modal-title">{pendingDeal.title}</h2>
              <dl>
                <div>
                  <dt>Store</dt>
                  <dd>{pendingDeal.storeName}</dd>
                </div>
                <div>
                  <dt>Price</dt>
                  <dd>{formatPrice(pendingDeal.salePrice, currency, rates)}</dd>
                </div>
                {pendingDeal.retailPrice ? (
                  <div>
                    <dt>Retail</dt>
                    <dd>{formatPrice(pendingDeal.retailPrice, currency, rates)}</dd>
                  </div>
                ) : null}
                {pendingDeal.savings ? (
                  <div>
                    <dt>Savings</dt>
                    <dd>{Math.round(Number(pendingDeal.savings))}%</dd>
                  </div>
                ) : null}
              </dl>
              <p className="modal-note">
                If the exact deal redirect is temporarily unavailable, use the store link as a fallback and search for the game there.
              </p>
              <div className="modal-actions">
                <button className="secondary-action" type="button" onClick={() => setPendingDeal(null)}>
                  Cancel
                </button>
                {pendingDeal.storeUrl ? (
                  <a className="store-fallback-link" href={pendingDeal.storeUrl} target="_blank" rel="noreferrer">
                    Visit store
                  </a>
                ) : null}
                <a href={getDealUrl(pendingDeal.dealID)} target="_blank" rel="noreferrer" onClick={() => setPendingDeal(null)}>
                  Open exact deal
                </a>
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

function DealTable({
  deals,
  currency,
  rates,
  onPreviewDeal,
  compact = false,
}: {
  deals: Deal[]
  currency: Currency
  rates: Partial<Record<Currency, number>>
  onPreviewDeal: (deal: DealLink) => void
  compact?: boolean
}) {
  if (!deals.length) {
    return (
      <div className="empty-state">
        <h2>Loading deals</h2>
        <p>Live prices will appear here once the deal feed responds.</p>
      </div>
    )
  }

  return (
    <div className="table-card">
      <table>
        <thead>
          <tr>
            <th>Game</th>
            <th>Store</th>
            <th>Price ({currency})</th>
            {!compact ? <th>Rating</th> : null}
            {!compact ? <th>Release</th> : null}
            <th>Deal</th>
          </tr>
        </thead>
        <tbody>
          {deals.map((deal) => (
            <tr key={deal.dealID}>
              <td>
                <div className="title-cell">
                  <img src={deal.thumb} alt="" />
                  <span>{deal.title}</span>
                </div>
              </td>
              <td>{deal.storeName ?? `Store ${deal.storeID}`}</td>
              <td>
                <strong>{formatPrice(deal.salePrice, currency, rates)}</strong>
              </td>
              {!compact ? <td>{deal.dealRating}</td> : null}
              {!compact ? <td>{releaseLabel(deal.releaseDate)}</td> : null}
              <td>
                <button
                  className="link-button"
                  type="button"
                  onClick={() =>
                    onPreviewDeal({
                      dealID: deal.dealID,
                      title: deal.title,
                      storeName: deal.storeName ?? `Store ${deal.storeID}`,
                      storeUrl: deal.storeUrl,
                      salePrice: deal.salePrice,
                      retailPrice: deal.normalPrice,
                      thumb: deal.thumb,
                      savings: deal.savings,
                    })
                  }
                >
                  View deal
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default App
