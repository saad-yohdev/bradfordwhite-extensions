import "@shopify/ui-extensions/preact";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

export default async () => {
    const orderId = shopify.data.selected?.[0]?.id;
    let initialValue = "Regular";
    try {
        initialValue = await getOrderType(orderId);
    } catch {
        initialValue = "Regular";
    }
    render(<Extension orderId={orderId} initialValue={initialValue} />, document.body);
};

async function adminGraphql(query, variables = {}) {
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

async function getOrderType(orderId) {
    if (!orderId) {
        return "Regular";
    }

    const { data } = await adminGraphql(
        `query GetOrderType($id: ID!) {
            node(id: $id) {
                ... on Order {
                    metafield(namespace: "custom", key: "order_type") {
                        value
                    }
                }
                ... on DraftOrder {
                    metafield(namespace: "custom", key: "order_type") {
                        value
                    }
                }
      }
    }`,
        { id: orderId }
    );

    return data?.node?.metafield?.value ?? "Regular";
}

async function saveOrderType(orderId, value) {
    if (!orderId) {
        throw new Error("Order ID is missing");
    }

    const json = await adminGraphql(
        `mutation SetOrderType($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) {
        userErrors { field message }
      }
    }`,
        {
            metafields: [
                {
                    ownerId: orderId,
                    namespace: "custom",
                    key: "order_type",
                    value,
                    type: "single_line_text_field",
                },
            ],
        }
    );

    const userErrors = json?.data?.metafieldsSet?.userErrors;
    if (userErrors?.length) {
        throw new Error(userErrors.map((error) => error.message).join(", "));
    }
}

async function getOrderTags(orderId) {
    if (!orderId) {
        return [];
    }

    const { data } = await adminGraphql(
        `query GetOrderTags($id: ID!) {
            node(id: $id) {
                ... on Order {
                    tags
                }
                ... on DraftOrder {
                    tags
                }
            }
        }`,
        { id: orderId }
    );

    return data?.node?.tags ?? [];
}

async function addTag(orderId, tag) {
    const json = await adminGraphql(
        `mutation AddTag($id: ID!, $tags: [String!]!) {
      tagsAdd(id: $id, tags: $tags) {
        userErrors { field message }
      }
    }`,
        { id: orderId, tags: [tag] }
    );

    const userErrors = json?.data?.tagsAdd?.userErrors;
    if (userErrors?.length) {
        throw new Error(userErrors.map((error) => error.message).join(", "));
    }
}

async function removeTag(orderId, tag) {
    const json = await adminGraphql(
        `mutation RemoveTag($id: ID!, $tags: [String!]!) {
      tagsRemove(id: $id, tags: $tags) {
        userErrors { field message }
      }
    }`,
        { id: orderId, tags: [tag] }
    );

    const userErrors = json?.data?.tagsRemove?.userErrors;
    if (userErrors?.length) {
        throw new Error(userErrors.map((error) => error.message).join(", "));
    }
}

function Extension({ orderId, initialValue }) {
    const { navigation } = shopify;
    const [orderType, setOrderType] = useState(initialValue || "Regular");
    const [currentTags, setCurrentTags] = useState([]);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;

        const loadTags = async () => {
            try {
                const tags = await getOrderTags(orderId);
                if (!cancelled) {
                    setCurrentTags(tags);
                }
            } catch {
                if (!cancelled) {
                    setCurrentTags([]);
                }
            }
        };

        loadTags();

        return () => {
            cancelled = true;
        };
    }, [orderId]);

    const handleSave = async () => {
        if (!orderId) {
            setError("No order selected.");
            return;
        }

        setSaving(true);
        setSaved(false);
        setError("");

        try {
            await saveOrderType(orderId, orderType);

            await removeTag(orderId, "Warranty");
            await removeTag(orderId, "Marketing");

            if (orderType === "Warranty") {
                await addTag(orderId, "Warranty");
            }
            if (orderType === "Marketing") {
                await addTag(orderId, "Marketing");
            }

            const refreshedTags = await getOrderTags(orderId);
            setCurrentTags(refreshedTags);

            setSaved(true);

            // Force admin page refresh so Shopify's native Tags block reflects mutations immediately.
            const match = String(orderId).match(/^gid:\/\/shopify\/(Order|DraftOrder)\/(\d+)$/);
            if (match) {
                const resourceType = match[1];
                const numericId = match[2];
                if (resourceType === "Order") {
                    navigation.navigate(`shopify:admin/orders/${numericId}`);
                } else {
                    navigation.navigate(`shopify:admin/draft_orders/${numericId}`);
                }
            }
        } catch {
            setError("Failed to save order type.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <s-admin-block heading="Order Type">
            <s-stack direction="block" gap="base">
                {error ? <s-banner tone="critical">{error}</s-banner> : null}

                <s-select
                    label=""
                    name="order_type"
                    value={orderType}
                    onChange={(e) => {
                        setOrderType(e.currentTarget.value);
                        setSaved(false);
                    }}
                >
                    <s-option value="Regular">Regular</s-option>
                    <s-option value="Warranty">Warranty</s-option>
                    <s-option value="Marketing">Marketing</s-option>
                </s-select>

                <s-stack direction="inline" justifyContent="end" gap="base">
                    <s-button variant="primary" loading={saving} onClick={handleSave}>
                        {saved ? "Saved!" : "Save"}
                    </s-button>
                </s-stack>
            </s-stack>
        </s-admin-block>
    );
}
