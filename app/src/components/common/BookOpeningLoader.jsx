export default function BookOpeningLoader() {
  return (
    <div className="book-opening-loader" role="status" aria-live="polite">
      <div className="book-opening-content">
        <img src="/brand-emblem.png" width="88" height="88" alt="" aria-hidden="true" />
        <div className="book-opening-copy">
          <strong>Opening your book</strong>
          <span>Getting your ledger ready</span>
        </div>
        <div className="book-opening-progress" aria-hidden="true" />
      </div>
    </div>
  );
}
