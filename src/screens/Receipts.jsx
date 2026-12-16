import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import { useActiveBusiness } from "../hooks/useActiveBusiness";
import { formatDate } from "../utils";

function formatMoney(value) {
  return Number(value || 0).toLocaleString();
}

function Receipts() {
  const { business } = useActiveBusiness();
  const [sales, setSales] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (!business) return;

    async function loadSales() {
      const { data, error } = await supabase
        .from("transactions")
        .select("*, products(name, price)")
        .eq("business_id", business.id)
        .eq("type", "sale")
        .order("created_at", { ascending: false });

      if (error) {
        console.error(error);
      } else {
        setSales(data || []);
      }
      setIsLoading(false);
    }

    loadSales();
  }, [business]);

  function openPrint(sale) {
    const win = window.open("", "_blank", "width=420,height=640");
    if (!win) return;
    const itemName = sale.products?.name || "Sale";
    const qty = sale.quantity || 1;
    const unitPrice = sale.products?.price;
    const total = sale.amount;
    const date = new Date(sale.created_at).toLocaleString();
    const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Receipt</title>
<style>
  body { font-family: system-ui, sans-serif; padding: 24px; color: #111; }
  .center { text-align: center; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  .muted { color: #666; font-size: 12px; }
  hr { border: none; border-top: 1px dashed #999; margin: 12px 0; }
  .row { display: flex; justify-content: space-between; font-size: 14px; margin: 4px 0; }
  .total { font-weight: 700; font-size: 16px; }
  .footer { margin-top: 16px; font-size: 11px; color: #666; text-align: center; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <div class="center">
    <h1>${business?.name || "Business"}</h1>
    <div class="muted">${business?.business_type || ""}</div>
  </div>
  <hr />
  <div class="row"><span>Date</span><span>${date}</span></div>
  <div class="row"><span>Receipt #</span><span>${String(sale.id).slice(0, 8)}</span></div>
  <hr />
  <div class="row"><span>${itemName} x ${qty}</span><span>TZS ${formatMoney(total)}</span></div>
  ${unitPrice ? `<div class="muted" style="text-align:right">unit: TZS ${formatMoney(unitPrice)}</div>` : ""}
  <hr />
  <div class="row total"><span>Total</span><span>TZS ${formatMoney(total)}</span></div>
  <div class="footer">
    Thank you for your business.<br/>
    ${business?.owner_name ? "Served by " + business.owner_name + "<br/>" : ""}
    bizdash-site.braxcode.com
  </div>
  <script>window.onload = function(){ window.print(); }</script>
</body>
</html>`;
    win.document.write(html);
    win.document.close();
  }

  return (
    <div className="debts">
      <div className="topbar">
        <div className="biz-name">Receipts</div>
      </div>

      {isLoading && <div className="empty-state">Loading sales...</div>}

      {!isLoading && sales.length === 0 && (
        <div className="empty-state">
          No sales logged yet. Log a sale to generate a receipt.
        </div>
      )}

      {!isLoading && sales.length > 0 && (
        <div className="debt-list">
          {sales.map((sale) => (
            <div key={sale.id} className="debt-item">
              <div className="debt-head">
                <div>
                  <div className="debt-customer">
                    {sale.products?.name || "Sale"}
                  </div>
                  <div className="debt-meta">
                    {formatDate(sale.created_at)} · TZS {formatMoney(sale.amount)}
                    {sale.quantity ? " · qty " + sale.quantity : ""}
                  </div>
                </div>
                <div className="debt-actions">
                  <button
                    className="debt-btn primary"
                    onClick={() => openPrint(sale)}
                  >
                    Print
                  </button>
                  <button
                    className="debt-btn"
                    onClick={() => setSelected(sale)}
                  >
                    View
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div className="debt-modal" onClick={() => setSelected(null)}>
          <div className="debt-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="debt-modal-title">Receipt preview</div>
            <div style={{ fontSize: 13, lineHeight: 1.6 }}>
              <div><strong>{business?.name}</strong></div>
              <div>{new Date(selected.created_at).toLocaleString()}</div>
              <div>Receipt #{String(selected.id).slice(0, 8)}</div>
              <hr />
              <div>
                {selected.products?.name || "Sale"} x {selected.quantity || 1} —
                TZS {formatMoney(selected.amount)}
              </div>
              <hr />
              <div><strong>Total: TZS {formatMoney(selected.amount)}</strong></div>
            </div>
            <div className="debt-modal-actions">
              <button className="debt-btn" onClick={() => setSelected(null)}>
                Close
              </button>
              <button
                className="debt-btn primary"
                onClick={() => openPrint(selected)}
              >
                Print
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Receipts;
