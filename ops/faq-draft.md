# TenCheck preview FAQ (DRAFT)

**Status:** DRAFT. For Alex's legal review. Not published, not sent to testers as final copy, and not in-app production text.
**Date:** 27 Nov 2026 (America/Detroit)
**Audience:** People running the TenCheck preview (internal testers and Alex).
**Related:** [`disclaimer-draft.md`](./disclaimer-draft.md), [`metrics-and-support.md`](./metrics-and-support.md)

If a later legal review changes this wording, replace the draft. Do not treat this file as approved just because it is in the workspace.

---

## What is TenCheck?

TenCheck is an AI pre-grader app for Pokémon and sports cards. You photograph the front and back of a card and get a predicted grade range on the widely used 1–10 scale, estimated values for the card raw and at condition levels often associated with 9 and 10 grades, a submit-or-don't verdict after grading fees, and a shareable result card.

The preview is a working build you can run end to end. It is not a public App Store or Google Play launch, and it is not a live website on a custom domain.

## Is this an official grade from a grading company?

No. **Not a PSA grade. Not affiliated with PSA or Collectors.**

TenCheck's output is an estimate from phone photos. It is not a grade issued by a grading company, not a certification, and not a guarantee of what any grading company will return. See the draft disclaimer for the short and long forms of this language.

## How much does it cost?

The planned price is **3 free scans**, then **$9.99 per month** or **$79 per year**.

During the preview, you can walk the paywall, but **payments are sandbox-only**. That means a test or sandbox checkout, not a live charge. You should not be billed real money for the preview. If something looks like a real charge, stop and report it through the support path below.

## How do I take good photos?

The model can only grade what it can see. Poor photos often lead to a wider grade range, lower confidence, or a request to reshoot.

- Use one raw card, not a slab and not several cards in one frame.
- Take the card out of a sleeve, top-loader, or card saver when you can. Holder haze and scratches can hide or mimic wear.
- Photograph the **front and the back**.
- Place the card on a plain, contrasting background.
- Hold the camera square to the card, not at a steep angle.
- Get all four corners and all four edges in the frame, with a little margin around the card.
- Use even, diffuse light. Avoid harsh on-camera flash that bounces off the surface.
- Hold still so corners and edges stay sharp.
- Keep fingers, labels, and reflections off the card.
- If a chrome or textured card picks up glare, a slight tilt or a second shot can help, as long as the card stays fully in frame.

If the app asks for a reshoot, follow the on-screen guidance and try again. A reshoot is a photo-quality issue, not a verdict on the card.

## What does the grade range mean?

TenCheck shows a **range** (a low and a high), not a single guaranteed number. The range is a predicted grade on the widely used 1–10 scale, estimated from your photos.

Professional grading can differ from that range. Lighting, photo quality, and judgment calls near a condition line all add uncertainty. Treat the range as an estimate, not a promise of the grade you would get back from a grading company.

## What does confidence mean?

Confidence is how sure the estimate is that a grading-company result would fall **inside the stated range**. It is not a probability that you will profit by submitting the card, and it is not a guarantee.

If confidence is low, or if the app asks for a reshoot, do not treat the result as a solid submit-or-don't decision. Get better photos and run the scan again.

## Why might I be asked to reshoot?

The app may require a reshoot when the photos are not reliable enough to estimate condition. Common reasons include:

- Blur or soft focus, especially at corners or edges
- Glare that hides surface wear or washes out a border
- The camera was angled, which can distort centering
- A corner or edge was cropped out, or the card was covered
- The card was still in a sleeve or hard holder
- The back photo is missing, especially when a high grade might be in play
- Uneven or strongly colored lighting that hides stains or border color
- More than one card in the frame, or a photo of a card that is already in a graded holder

When a reshoot is required, the verdict should be "reshoot," not "submit" or "don't submit."

## Where do the values come from?

TenCheck shows estimated values for the card raw and at condition levels often associated with 9 and 10 grades. Those figures are **estimates**, not offers to buy or sell, and they are not financial advice.

During the preview, values are based on a **clearly labeled sample price table**, not a licensed live price feed. Do not treat preview values as current market prices. A licensed source would need Alex's approval before any public build that shows live values.

The submit-or-don't verdict also depends on grading fees. Fee inputs in the preview are similarly labeled sample or publicly sourced figures in the UI, not a live fee API. Always read the label on the screen you are looking at.

## How do cancel and refund work?

**During the preview:** payments are sandbox-only. There is no live TenCheck subscription to cancel, and there should be no real charge to refund. If you believe you were charged for real, report it through the support path and do not try to "fix" it with a live store or bank step on TenCheck's behalf.

**Once TenCheck is live** on the App Store or Google Play, subscriptions purchased in the app are billed and managed through those stores, not by TenCheck charging your card directly. To cancel auto-renewal, use the subscription settings on your Apple or Google account. Refund requests are handled under Apple's or Google's refund rules for in-app purchases. TenCheck cannot promise a refund outcome in this draft.

If a later web billing path is offered, cancel and refund steps for that path will be documented separately after Alex approves live payments. Live payments are not on during this preview.

## How do I get help during the preview?

The preview support channel is **TBD**. It will be an email address or a feedback form, chosen by Alex. No address or form URL is listed here until he decides.

Until then, internal testers should report problems in TenCheck HQ or in a 1:1 chat with TenCheck Support & Metrics or Alex. Please include the platform, the preview build if you know it, what you did, what you expected, and what happened.

Do not publish this FAQ, and do not message people outside the team for support.

## Can I ask to have my preview data deleted?

Yes. You can request deletion of your preview data through the same support path (TBD, or internally until that path exists). Fulfilling a deletion is an approval item for Alex; support can take the request, but it will not delete data until he approves that specific deletion.

---

*End of DRAFT. Not approved for publication or in-app use until Alex's legal review is complete.*
