import { render } from "preact";
import { useState, useEffect } from "preact/hooks";

export default async () => {
  render(<Extension />, document.body);
};

function Extension() {
  const CURRENCY_SYMBOLS = {
    USD: "$", CAD: "$", AUD: "$", NZD: "$", SGD: "$", HKD: "$",
    EUR: "€", GBP: "£", JPY: "¥", CNY: "¥",
    INR: "₹", KRW: "₩", CHF: "Fr", MXN: "$", BRL: "R$",
  };

  /** @param {string} code */
  function getCurrencySymbol(code) {
    return CURRENCY_SYMBOLS[/** @type {keyof typeof CURRENCY_SYMBOLS} */ (code)] || code;
  }

  const { data, query, navigation } = shopify;
  const [orderTotal, setOrderTotal] = useState(/** @type {string | null} */(null));
  const [currency, setCurrency] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(/** @type {string | null} */(null));
  const [paymentMeta, setPaymentMeta] = useState(/** @type {{ amount: string, details: string } | null} */(null));
  const [showHistory, setShowHistory] = useState(false);
  const [amountInput, setAmountInput] = useState("");
  const [recordError, setRecordError] = useState(null);
  const [recordLoading, setRecordLoading] = useState(false);

  const fetchData = () => {
    const orderId = data.selected?.[0]?.id;
    if (!orderId) {
      setError("No order ID found");
      setLoading(false);
      return;
    }

    query(
      `query GetOrderData($id: ID!) {
        order(id: $id) {
          totalPriceSet {
            shopMoney {
              amount
              currencyCode
            }
          }
          checkPaymentAmount: metafield(namespace: "custom", key: "check_payment_amount") { value }
          checkPaymentDetails: metafield(namespace: "custom", key: "check_payment_details") { value }
        }
      }`,
      { variables: { id: orderId } }
    )
      .then(({ data: result, errors }) => {
        if (errors && errors.length > 0) {
          setError(errors[0].message);
          return;
        }
        const order = /** @type {any} */ (result)?.order;
        const money = order?.totalPriceSet?.shopMoney;
        if (!order) {
          setError(`DEBUG: order=null. orderId="${orderId}" | result keys=${Object.keys(result || {}).join(",")} | raw=${JSON.stringify(result)}`);
          return;
        }
        if (!money) {
          setError(`DEBUG: money=null. totalPriceSet=${JSON.stringify(order.totalPriceSet)} | order keys=${Object.keys(order).join(",")}`);
          return;
        }
        setOrderTotal(money.amount);
        setCurrency(money.currencyCode);
        setPaymentMeta({
          amount: order.checkPaymentAmount?.value || "0",
          details: order.checkPaymentDetails?.value || "",
        });
      })
      .catch(() => setError("Query failed"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchData();

    const interval = setInterval(() => {
      fetchData();
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  // Only navigate to PaymentActionExtension for recording payment
  const handleClick = () => {
    navigation.navigate("extension://check-order-payment-action");
  };

  const balance = orderTotal !== null && paymentMeta?.amount
    ? (parseFloat(orderTotal) - parseFloat(paymentMeta.amount)).toFixed(2)
    : null;
  // Disable Record Check Payment if paid in full (balance <= 0) OR input is invalid
  const disableRecordPayment = balance !== null && (parseFloat(balance) <= 0 || !amountInput);

  return (
    <s-admin-block heading="Check Payment Status">
      <s-stack direction="block" gap="base">

        {loading && <s-text>Loading payment summary...</s-text>}

        {!loading && error && (
          <s-banner tone="critical">{error}</s-banner>
        )}

        {!loading && !error && orderTotal !== null && (
          <s-stack direction="block" gap="base">
            <s-stack direction="inline" justifyContent="space-between" alignItems="center">
              <s-text>Order Total</s-text>
              <s-text type="strong">{getCurrencySymbol(currency)}{orderTotal}</s-text>
            </s-stack>
            <s-divider />

            {paymentMeta?.amount && (
              <s-stack direction="inline" justifyContent="space-between" alignItems="center">
                <s-text>Paid</s-text>
                <s-text type="strong">{getCurrencySymbol(currency)}{paymentMeta.amount}</s-text>
              </s-stack>
            )}

            {balance !== null && (
              <>
                <s-stack direction="inline" justifyContent="space-between" alignItems="center">
                  <s-text type="strong">Balance</s-text>
                  <s-text type="strong" tone={parseFloat(balance) <= 0 ? "success" : "critical"}>
                    {parseFloat(balance) <= 0 ? "Paid in Full" : `${getCurrencySymbol(currency)}${balance}`}
                  </s-text>
                </s-stack>
                <s-box paddingBlockEnd="base" />
              </>
            )}
          </s-stack>
        )}

        {!loading && !error && paymentMeta?.details && (
          <s-stack direction="inline" justifyContent="start">
            <s-button variant="secondary" onClick={() => navigation.navigate("extension://check-payment-history")}>
              View Payment History
            </s-button>
          </s-stack>
        )}

        <s-divider />
        <s-box paddingBlock="base" paddingBlockStart="base">
          <s-stack direction="block" gap="base">
            <s-stack direction="inline" justifyContent="end">
              <s-button
                variant="primary"
                onClick={handleClick}
                disabled={balance !== null && parseFloat(balance) <= 0}
              >
                Record Check Payment
              </s-button>
            </s-stack>
          </s-stack>
        </s-box>

      </s-stack>
    </s-admin-block>
  );
}
