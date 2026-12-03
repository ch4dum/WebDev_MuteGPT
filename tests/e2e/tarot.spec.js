const { test: base, expect } = require("@playwright/test");
const { predictionTitle, signInForTest, startReadingFixture } = require("./reading-fixture");

const question = "วันนี้ควรโฟกัสอะไร";
const test = base.extend({
    reading: async ({ page }, use) => {
        const fixture = await startReadingFixture();
        try {
            await signInForTest(page);
            await use(fixture);
        } finally {
            await fixture.close();
        }
    },
});

async function submitTarotReading(page, origin) {
    await page.goto(`${origin}/tarot`);
    const quota = page.locator("#reading-quota-badge");
    await expect(quota).toHaveText("เหลือสิทธิ์ดูดวงวันนี้ 5/5 ครั้ง");

    await page.getByRole("button", { name: /ดวงรายวัน/ }).click();
    const questionInput = page.locator("#user-input");
    await questionInput.fill(question);
    await questionInput.press("Enter");

    const predictButton = page.getByRole("button", { name: "ทำนาย", exact: true });
    await expect(predictButton).toBeDisabled();
    await page.locator(".deck-card-circle").last().click();
    await expect(predictButton).toBeEnabled();
    await predictButton.click();
    return quota;
}

test("a Tarot reading renders the prediction and uses one daily credit", async ({ page, reading }) => {
    const quota = await submitTarotReading(page, reading.origin);

    await expect(page.getByRole("heading", { name: predictionTitle })).toBeVisible();
    await expect(quota).toHaveText("เหลือสิทธิ์ดูดวงวันนี้ 4/5 ครั้ง");
    expect(reading.readingRequests).toHaveLength(1);
    expect(reading.readingRequests[0]).toMatchObject({ question, cards: [{ name: expect.any(String) }] });
    expect(reading.refundCount).toBe(0);
});

test("retrying after an overload reuses the selected card and charges only for success", async ({ page, reading }) => {
    reading.upstreamStatuses.push(503, 200);
    const quota = await submitTarotReading(page, reading.origin);

    await expect(page.getByText("ตอนนี้ AI มีผู้ใช้งานมาก ลองใหม่อีกครั้งในอีกสักครู่", { exact: true })).toBeVisible();
    expect(reading.refundCount).toBe(1);
    const quotaResponse = await page.request.get(`${reading.origin}/api/v1/reading-usage`, {
        headers: { Authorization: "Bearer local-e2e-token" },
    });
    expect(await quotaResponse.json()).toMatchObject({ used: 0, remaining: 5 });

    const retry = page.getByRole("button", { name: "ลองอีกครั้ง", exact: true });
    await retry.evaluate(button => {
        button.click();
        button.click();
    });

    await expect(page.getByRole("heading", { name: predictionTitle })).toBeVisible();
    await expect(quota).toHaveText("เหลือสิทธิ์ดูดวงวันนี้ 4/5 ครั้ง");
    await expect(retry).toHaveCount(0);
    expect(reading.readingRequests).toHaveLength(2);
    expect(reading.readingRequests[1]).toEqual(reading.readingRequests[0]);
    expect(reading.messages.filter(message => message.role === "user")).toHaveLength(1);
});
