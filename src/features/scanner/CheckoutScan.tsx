// Checkout's camera (decided 2026-12-25), loaded on the first tap on SCAN: the camera, its sheets,
// and for an owner the ways to register a new barcode.
import inventoryCss from "../../../css/inventory.css?inline";
import { useEffect, useState } from "react";
import { ArchivedPrompt } from "../../app/ArchivedPrompt";
import { useRepositories } from "../../app/repositories";
import { atProductLimit, limitReachedText } from "../../domain/productLimit";
import type { ArchivedItem, InventoryData, InventoryProduct } from "../../repositories";
import { ProductForm } from "../inventory/ProductForm";
import { ProductLimitDialog } from "../inventory/ProductLimit";
import { PickProduct } from "./PickProduct";
import { ScanCamera, type ScanCameraProps } from "./ScanCamera";
import { ItemSheet, NewBarcodeSheet, type ItemSheetProps } from "./ScanSheets";

/** "form": Add Product. "pick" and "save": giving the barcode to a product already in Merx. */
export type ScanView = "camera" | "form" | "pick" | "save";

export type CheckoutScanProps = Omit<ScanCameraProps, "purpose" | "unknown" | "children"> & {
  view: ScanView;
  owner: boolean;
  item: ItemSheetProps | null;
  /** A barcode that is not in the store, waiting for an answer. */
  newCode: string | null;
  /** Another problem with that barcode, such as one used by two products. */
  problem: string | null;
  onKeepScanning: () => void;
  onOpen: (view: ScanView) => void;
  /** Back one screen, without answering. */
  onBack: () => void;
  /** The barcode now belongs to a product. */
  onSaved: (barcode: string, productId?: string) => void;
};

export function CheckoutScan({
  view,
  owner,
  item,
  newCode,
  problem,
  onKeepScanning,
  onOpen,
  onBack,
  onSaved,
  ...camera
}: CheckoutScanProps) {
  if (view === "form")
    return <AddScannedProduct barcode={newCode ?? ""} onClose={onBack} onSaved={onSaved} />;
  if (view === "pick" || view === "save")
    return (
      <PickProduct
        code={newCode ?? ""}
        asking={view === "save"}
        onAsk={() => onOpen("save")}
        onBack={onBack}
        onSaved={onSaved}
      />
    );
  return (
    <ScanCamera {...camera} purpose="checkout" unknown={newCode !== null}>
      {newCode !== null ? (
        <NewBarcodeSheet
          code={newCode}
          {...(problem ? { title: problem } : {})}
          owner={owner}
          onPick={() => onOpen("pick")}
          onAdd={() => onOpen("form")}
          onKeepScanning={onKeepScanning}
        />
      ) : item ? (
        <ItemSheet {...item} />
      ) : null}
    </ScanCamera>
  );
}

/**
 * The same Add Product form as Inventory, with the scanned number filled in. Saving works as it
 * does there, an archived name included; the owner then goes back to the camera.
 */
function AddScannedProduct({
  barcode,
  onClose,
  onSaved,
}: {
  barcode: string;
  onClose: () => void;
  onSaved: (barcode: string) => void;
}) {
  const { inventory, archive } = useRepositories();
  const [data, setData] = useState<InventoryData | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState<{
    product: InventoryProduct | null;
    status: string;
    code: string;
  }>({ product: null, status: "", code: barcode });
  const [archived, setArchived] = useState<{
    item: ArchivedItem;
    createNew: () => Promise<unknown>;
  } | null>(null);

  // Inventory's styles for the form, only while it shows.
  useEffect(() => {
    const style = document.createElement("style");
    style.dataset.pageStyle = "scan-product-form";
    style.textContent = inventoryCss;
    document.head.append(style);
    return () => style.remove();
  }, []);
  useEffect(() => {
    let live = true;
    void inventory.load().then((result) => {
      if (!live) return;
      if (result.ok) setData(result.value);
      else setMessage(result.message);
    });
    return () => {
      live = false;
    };
  }, [inventory]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !archived) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [archived, onClose]);

  async function save(product: InventoryProduct) {
    setBusy(true);
    setMessage(null);
    const result = await inventory.saveProduct(product);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    onSaved(product.barcode);
  }

  // At the store's product limit there is nothing to fill in: OK goes back to the camera.
  const atLimit = atProductLimit(data?.productLimit);
  return (
    <div className="inventory-page scan-form-layer">
      {data?.productLimit && atLimit && (
        <ProductLimitDialog text={limitReachedText(data.productLimit.limit)} onClose={onClose} />
      )}
      {message && (
        <p className="scan-form-message" role="alert">
          {message}
        </p>
      )}
      {data && !atLimit && (
        <ProductForm
          key={`${box.product?.id ?? "new"}-${box.code}`}
          product={box.product}
          category={box.product?.category ?? ""}
          data={data}
          busy={busy}
          lookupStatus={box.status}
          newBarcode={box.code}
          onOpen={(product, status, code) =>
            setBox({ product, status, code: code ?? (product ? "" : box.code) })
          }
          onClose={onClose}
          onSave={async (product) => {
            // Only a new product can clash with an archived one, as in Inventory.
            if (box.product) return save(product);
            const found = await archive.findArchived("product", product.name);
            if (found.ok && found.value) {
              setArchived({ item: found.value, createNew: () => save(product) });
              return;
            }
            await save(product);
          }}
        />
      )}
      {archived && (
        <ArchivedPrompt
          item={archived.item}
          onClose={() => setArchived(null)}
          onCreateNew={() => {
            const create = archived.createNew;
            setArchived(null);
            void create();
          }}
          onRestore={async () => {
            const result = await archive.restore(archived.item.kind, archived.item.id);
            if (!result.ok) return result.message;
            setArchived(null);
            onSaved(barcode);
            return null;
          }}
        />
      )}
    </div>
  );
}
