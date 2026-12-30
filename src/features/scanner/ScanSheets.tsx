// The sheets at the bottom of the camera screen (decided 2026-12-25).

export type ItemSheetProps = {
  /** ADDED TO THE CART, NOW 2 IN THE CART, REMOVED FROM THE CART, or the app's own message. */
  tag: string;
  tone: "added" | "removed" | "problem";
  name: string;
  price: string;
  /** How many are in the cart; null for a product sold by weight (no minus or plus, as in the cart). */
  quantity: number | null;
  /** "2 items in the cart". */
  count: string;
  total: string;
  onLess: () => void;
  onMore: () => void;
  onGoToCart: () => void;
};

/** The last product scanned: what happened, its price, how many, and the cart. */
export function ItemSheet({
  tag,
  tone,
  name,
  price,
  quantity,
  count,
  total,
  onLess,
  onMore,
  onGoToCart,
}: ItemSheetProps) {
  return (
    <section className="scan-sheet" aria-label="Last scanned">
      <div className="scan-sheet-head" role="status">
        <span className={`scan-tag is-${tone}`}>{tag}</span>
        <b className="scan-name">{name}</b>
      </div>
      <div className="scan-price-row">
        <b className="scan-price">{price}</b>
        {quantity !== null && (
          <div className="scan-stepper">
            <button type="button" aria-label={`One less ${name}`} onClick={onLess}>
              −
            </button>
            <b aria-label={`${quantity} in the cart`}>{quantity}</b>
            <button type="button" aria-label={`One more ${name}`} onClick={onMore}>
              +
            </button>
          </div>
        )}
      </div>
      <div className="scan-cart-row">
        <span>{count}</span>
        <b>{`TOTAL ${total}`}</b>
      </div>
      <button type="button" className="scan-primary" onClick={onGoToCart}>
        GO TO CART
      </button>
    </section>
  );
}

const NOT_REGISTERED = "This barcode is not registered";

/**
 * A barcode that is not in the store. An owner can give it to a product that is already in Merx
 * (many have no barcode yet), or add it as a new one.
 */
export function NewBarcodeSheet({
  code,
  title = NOT_REGISTERED,
  owner,
  onPick,
  onAdd,
  onKeepScanning,
}: {
  code: string;
  /** Another problem with the barcode, such as one used by two products. */
  title?: string;
  owner: boolean;
  onPick: () => void;
  onAdd: () => void;
  onKeepScanning: () => void;
}) {
  const asks = owner && title === NOT_REGISTERED;
  return (
    <section className="scan-sheet is-new" aria-label="New barcode">
      <div className="scan-sheet-head" role="status">
        <h3>{title}</h3>
        <span className="scan-code">{code}</span>
        {asks && <p className="scan-question">Is this product already in Merx?</p>}
        {!owner && title === NOT_REGISTERED && <p>Ask the owner to add it.</p>}
      </div>
      <div className="scan-sheet-actions">
        {asks && (
          <>
            <button type="button" className="scan-primary" onClick={onPick}>
              YES, PICK IT
            </button>
            <button type="button" className="scan-secondary" onClick={onAdd}>
              NO, ADD IT AS NEW
            </button>
          </>
        )}
        <button
          type="button"
          className={asks ? "scan-plain" : "scan-secondary"}
          onClick={onKeepScanning}
        >
          KEEP SCANNING
        </button>
      </div>
    </section>
  );
}
