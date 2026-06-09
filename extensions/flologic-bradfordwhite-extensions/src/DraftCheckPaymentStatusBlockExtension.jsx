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

    const fetchData = () => {
        const draftOrderId = data.selected?.[0]?.id;
        if (!draftOrderId) {
            setError("No draft order ID found");
            setLoading(false);
            return;
        }

        query(
            `query GetDraftOrderData($id: ID!) {
        draftOrder(id: $id) {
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
            { variables: { id: draftOrderId } }
        )
            .then(({ data: result, errors }) => {
                if (errors && errors.length > 0) {
                    setError(errors[0].message);
                    return;
                }
                const draftOrder = /** @type {any} */ (result)?.draftOrder;
                const money = draftOrder?.totalPriceSet?.shopMoney;
                if (!draftOrder) {
                    setError(`DEBUG: draftOrder=null. draftOrderId="${draftOrderId}" | result keys=${Object.keys(result || {}).join(",")} | raw=${JSON.stringify(result)}`);
                    return;
                }
                if (!money) {
                    setError(`DEBUG: money=null. totalPriceSet=${JSON.stringify(draftOrder.totalPriceSet)} | draftOrder keys=${Object.keys(draftOrder).join(",")}`);
                    return;
                }
                setOrderTotal(money.amount);
                setCurrency(money.currencyCode);
                setPaymentMeta({
                    amount: draftOrder.checkPaymentAmount?.value || "0",
                    details: draftOrder.checkPaymentDetails?.value || "",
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

    const balance = orderTotal !== null && paymentMeta?.amount
        ? (parseFloat(orderTotal) - parseFloat(paymentMeta.amount)).toFixed(2)
        : null;

    const handleClick = () => {
        navigation.navigate("extension://check-draft-payment-action");
    };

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
                            <s-text>Draft Order Total</s-text>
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
