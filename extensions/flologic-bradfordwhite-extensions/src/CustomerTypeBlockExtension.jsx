import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

const CUSTOMER_TYPE_OPTIONS = [
    { value: "Regular", label: "Regular Customer" },
    { value: "TradePro", label: "TradePro" },
    { value: "Buy/Sell Rep", label: "Buy/Sell Rep" },
];

const METAFIELD_NAMESPACE = "custom";
const METAFIELD_KEY = "customer_type";

export default async () => {
    render(<Extension />, document.body);
};

async function gql(query, variables = {}) {
    const response = await fetch("shopify:admin/api/graphql.json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
    });
    const json = await response.json();
    if (json?.errors?.length) {
        throw new Error(json.errors[0].message || "GraphQL request failed.");
    }
    return json;
}

function Extension() {
    const customerId = shopify.data.selected?.[0]?.id;
    const [selectedType, setSelectedType] = useState("Regular");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!customerId) {
            setError("No customer selected.");
            setLoading(false);
            return;
        }

        gql(
            `query GetCustomerType($id: ID!) {
        customer(id: $id) {
          metafield(namespace: "${METAFIELD_NAMESPACE}", key: "${METAFIELD_KEY}") {
            value
          }
        }
      }`,
            { id: customerId }
        )
            .then(({ data, errors }) => {
                if (errors?.length) {
                    setError(errors[0].message);
                    return;
                }
                const value = data?.customer?.metafield?.value;
                if (value) {
                    setSelectedType(value);
                }
            })
            .catch((err) => setError(err?.message || "Failed to load customer type."))
            .finally(() => setLoading(false));
    }, [customerId]);

    const handleSave = async () => {
        if (!customerId) {
            setError("No customer selected.");
            return;
        }

        setSaving(true);
        setSaved(false);
        setError("");

        try {
            const { data, errors } = await gql(
                `mutation MetafieldsSet($metafields: [MetafieldsSetInput!]!) {
          metafieldsSet(metafields: $metafields) {
            userErrors { field message }
          }
        }`,
                {
                    metafields: [
                        {
                            ownerId: customerId,
                            namespace: METAFIELD_NAMESPACE,
                            key: METAFIELD_KEY,
                            value: selectedType,
                            type: "single_line_text_field",
                        },
                    ],
                }
            );

            const userErrors = data?.metafieldsSet?.userErrors ?? [];
            if (userErrors.length > 0 || errors?.length > 0) {
                const message =
                    userErrors[0]?.message ?? errors?.[0]?.message ?? "Failed to save customer type.";
                setError(message);
                return;
            }

            setSaved(true);
        } catch (err) {
            setError(err?.message || "Failed to save customer type.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <s-admin-block heading="Customer Type">
            <s-stack direction="block" gap="base">
                {loading ? (
                    <s-spinner accessibilityLabel="Loading customer type" />
                ) : (
                    <>
                        {error ? <s-banner tone="critical">{error}</s-banner> : null}

                        <s-select
                            label=""
                            name="customer_type"
                            value={selectedType}
                            onChange={(e) => {
                                setSelectedType(e.currentTarget.value);
                                setSaved(false);
                            }}
                        >
                            {CUSTOMER_TYPE_OPTIONS.map((option) => (
                                <s-option key={option.value} value={option.value}>
                                    {option.label}
                                </s-option>
                            ))}
                        </s-select>

                        <s-stack direction="inline" justifyContent="end" gap="base">
                            <s-button variant="primary" onClick={handleSave} loading={saving}>
                                {saved ? "Saved!" : "Save"}
                            </s-button>
                        </s-stack>
                    </>
                )}
            </s-stack>
        </s-admin-block>
    );
}
