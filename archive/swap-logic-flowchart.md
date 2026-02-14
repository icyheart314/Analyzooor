# Swap Detection Logic - Visual Flow Chart

## Current Code Logic (Lines 147-171)

```
START: Process Webhook
        |
        v
Filter tokenTransfers by feePayer
        |
        +---> tokensSent = tokens FROM feePayer
        +---> tokensReceived = tokens TO feePayer
        |
        v
================================================================================
DETERMINE WHAT WAS SOLD:
================================================================================
        |
        v
    [Check: tokensSent.length > 0?]
        |
        +--- YES (length = 1, 2, 3, etc.) ---> Use tokensSent[0].mint
        |                                      (ONLY takes FIRST token)
        |                                      soldMint = tokensSent[0].mint
        |                                      soldAmount = tokensSent[0].tokenAmount
        |
        +--- NO (length = 0) ----------------> [Check: solBalanceChange < 0?]
                                                  |
                                                  +--- YES ---> User sold SOL
                                                  |             soldMint = SOL_TOKEN
                                                  |             soldAmount = |solBalanceChange| / 1e9
                                                  |
                                                  +--- NO ----> SKIP SWAP
                                                                "Cannot determine what was sold"
                                                                EXIT

================================================================================
DETERMINE WHAT WAS BOUGHT:
================================================================================
        |
        v
    [Check: tokensReceived.length > 0?]
        |
        +--- YES (length = 1, 2, 3, etc.) --> Use tokensReceived[0].mint
        |                                     (ONLY takes FIRST token)
        |                                     boughtMint = tokensReceived[0].mint
        |                                     boughtAmount = tokensReceived[0].tokenAmount
        |
        +--- NO (length = 0) ---------------> [Check: solBalanceChange > 0?]
                                                 |
                                                 +--- YES ---> User bought SOL
                                                 |             boughtMint = SOL_TOKEN
                                                 |             boughtAmount = solBalanceChange / 1e9
                                                 |
                                                 +--- NO ----> SKIP SWAP
                                                               "Cannot determine what was bought"
                                                               EXIT
        |
        v
    SUCCESS: Store Swap Data
        |
        v
    END
```

---

## Real Examples

### Example 1: User sells Token A, buys SOL
```
Webhook Data:
- feePayer: UserWallet123
- tokenTransfers: [
    {fromUserAccount: UserWallet123, mint: TokenA, amount: 1000}
  ]
- nativeBalanceChange: +2.5 (SOL)

Processing:
1. Filter by feePayer
   tokensSent = [TokenA]      (length = 1)
   tokensReceived = []        (length = 0)

2. Determine SOLD:
   tokensSent.length > 0?  → YES (length = 1)
   ✅ soldMint = TokenA
   ✅ soldAmount = 1000

3. Determine BOUGHT:
   tokensReceived.length > 0?  → NO (length = 0)
   solBalanceChange > 0?  → YES (+2.5)
   ✅ boughtMint = SOL
   ✅ boughtAmount = 2.5

Result: User sold 1000 TokenA, bought 2.5 SOL ✅
```

### Example 2: User sells SOL, buys Token B
```
Webhook Data:
- feePayer: UserWallet123
- tokenTransfers: [
    {toUserAccount: UserWallet123, mint: TokenB, amount: 5000}
  ]
- nativeBalanceChange: -1.8 (SOL)

Processing:
1. Filter by feePayer
   tokensSent = []            (length = 0)
   tokensReceived = [TokenB]  (length = 1)

2. Determine SOLD:
   tokensSent.length > 0?  → NO (length = 0)
   solBalanceChange < 0?  → YES (-1.8)
   ✅ soldMint = SOL
   ✅ soldAmount = 1.8

3. Determine BOUGHT:
   tokensReceived.length > 0?  → YES (length = 1)
   ✅ boughtMint = TokenB
   ✅ boughtAmount = 5000

Result: User sold 1.8 SOL, bought 5000 TokenB ✅
```

### Example 3: User sells Token A, buys Token B (no SOL involved)
```
Webhook Data:
- feePayer: UserWallet123
- tokenTransfers: [
    {fromUserAccount: UserWallet123, mint: TokenA, amount: 1000},
    {toUserAccount: UserWallet123, mint: TokenB, amount: 5000}
  ]
- nativeBalanceChange: 0

Processing:
1. Filter by feePayer
   tokensSent = [TokenA]      (length = 1)
   tokensReceived = [TokenB]  (length = 1)

2. Determine SOLD:
   tokensSent.length > 0?  → YES (length = 1)
   ✅ soldMint = TokenA
   ✅ soldAmount = 1000

3. Determine BOUGHT:
   tokensReceived.length > 0?  → YES (length = 1)
   ✅ boughtMint = TokenB
   ✅ boughtAmount = 5000

Result: User sold 1000 TokenA, bought 5000 TokenB ✅
```

---

## THE PROBLEM: What if length > 1?

### Example 4: User sells TWO tokens for SOL (RARE!)
```
Webhook Data:
- feePayer: UserWallet123
- tokenTransfers: [
    {fromUserAccount: UserWallet123, mint: TokenA, amount: 1000},
    {fromUserAccount: UserWallet123, mint: TokenB, amount: 500}
  ]
- nativeBalanceChange: +3.0 (SOL)

Processing:
1. Filter by feePayer
   tokensSent = [TokenA, TokenB]  ⚠️ (length = 2)
   tokensReceived = []            (length = 0)

2. Determine SOLD:
   tokensSent.length > 0?  → YES (length = 2)
   ❌ soldMint = TokenA         (ONLY FIRST TOKEN!)
   ❌ soldAmount = 1000         (IGNORES TokenB!)

3. Determine BOUGHT:
   tokensReceived.length > 0?  → NO
   solBalanceChange > 0?  → YES (+3.0)
   ✅ boughtMint = SOL
   ✅ boughtAmount = 3.0

Result: ❌ WRONG!
Recorded: "User sold 1000 TokenA, bought 3.0 SOL"
Reality:  "User sold 1000 TokenA + 500 TokenB, bought 3.0 SOL"
           (TokenB is MISSING!)
```

---

## Why Use `> 0` Instead of `=== 1`?

### Option A: Using `=== 1` (Strict)
```javascript
if (tokensSent.length === 1) {
  // Use token
} else if (solBalanceChange < 0) {
  // Use SOL
}
```

**Problem:** If `tokensSent.length === 2`, it skips to `else if` and uses SOL instead!
```
tokensSent = [TokenA, TokenB]  (length = 2)

Check: tokensSent.length === 1?  → NO (it's 2)
Goes to: solBalanceChange < 0?   → NO (it's +3.0)
Result: SKIP SWAP "Cannot determine what was sold"
```
This is WRONG because we DO know what was sold (TokenA and TokenB), we just can't handle it.

### Option B: Using `> 0` (Lenient - CURRENT)
```javascript
if (tokensSent.length > 0) {
  // Use token
} else if (solBalanceChange < 0) {
  // Use SOL
}
```

**Behavior:** If `tokensSent.length === 2`, it uses the FIRST token only:
```
tokensSent = [TokenA, TokenB]  (length = 2)

Check: tokensSent.length > 0?  → YES (2 is > 0)
Uses: tokensSent[0] = TokenA   (IGNORES TokenB)
Result: PARTIAL DATA ⚠️
```
This is also WRONG, but at least it doesn't crash and saves SOME data.

### Option C: Using `> 0` WITH VALIDATION (BEST)
```javascript
if (tokensSent.length > 1) {
  console.log('Swap skipped: Multiple tokens sent');
  return;
} else if (tokensSent.length === 1) {
  // Use token
} else if (solBalanceChange < 0) {
  // Use SOL
}
```

**Behavior:** Explicitly reject multi-token swaps:
```
tokensSent = [TokenA, TokenB]  (length = 2)

Check: tokensSent.length > 1?  → YES (2 > 1)
Result: SKIP SWAP "Multiple tokens sent - not supported" ✅
```
This is CORRECT - we admit we can't handle it and skip cleanly.

---

## Summary

| Scenario | tokensSent.length | Current Code (`> 0`) | With Validation (`> 1` check) |
|----------|-------------------|----------------------|-------------------------------|
| Token → SOL | 1 | ✅ Works | ✅ Works |
| SOL → Token | 0 | ✅ Works (fallback) | ✅ Works (fallback) |
| Token → Token | 1 | ✅ Works | ✅ Works |
| 2 Tokens → SOL | 2 | ❌ Uses only first | ✅ Skips with warning |

**Why `> 0`?**
- It's a **catch-all** that handles 1, 2, 3, or more tokens
- Prevents crashes
- But silently ignores extra tokens ⚠️

**Why Add Validation?**
- Makes it **explicit** that we only support 0 or 1 tokens
- Rejects complex swaps with a clear message
- Prevents silent data loss ✅
