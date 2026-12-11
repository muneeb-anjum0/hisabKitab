package com.muneebanjum.hisabkitab;

import org.junit.Test;
import static org.junit.Assert.*;

public class BankKeywordTest {
    @Test public void suppliedNayaPayNotificationsMatch() {
        assertTrue(NayaPayListener.matches("Off it goes 💸", "Off it goes"));
        assertTrue(NayaPayListener.matches("Cha-Ching! 🤑", "Cha-Ching"));
        assertTrue(NayaPayListener.matches("Rs. 1 sent to Someone. Your wallet's seen better days.", "sent to"));
        assertTrue(NayaPayListener.matches("Rs. 4 received from Someone. Just the kind of notification we like.", "received from"));
    }

    @Test public void newlyAddedAlternativesMatchWithoutSubstringFalsePositives() {
        assertTrue(NayaPayListener.matches("PAYMENT COMPLETE", "Off it goes,payment complete"));
        assertTrue(NayaPayListener.matches("PKR 2,500 credited to your account", "received from,credited"));
        assertFalse(NayaPayListener.matches("Unpaid bill reminder", "paid"));
        assertFalse(NayaPayListener.matches("Promotion", ""));
    }

    @Test public void twoDistinctWordsAllowChangedOrderAndExtraWords() {
        assertTrue(NayaPayListener.matchScore("Transfer complete Rs. 500 sent successfully to Ali", "Off it goes sent to") >= 2);
        assertTrue(NayaPayListener.matchScore("Money arrived from Ali and was received today", "Cha-Ching received from") >= 2);
        assertTrue(NayaPayListener.matchScore("Goes out now", "Off it goes") == 0);
        assertEquals(2, NayaPayListener.matchScore("GOES somewhere OFF", "Off it goes"));
        assertEquals(2, NayaPayListener.matchScore("Money sent", "Money sent to account"));
    }

    @Test public void sharedWordsAreWholeUniqueWordsAndStayWithinOneSavedEntry() {
        assertEquals(0, NayaPayListener.matchScore("sent sent sent", "sent to account"));
        assertEquals(0, NayaPayListener.matchScore("resent token", "sent to"));
        assertEquals(0, NayaPayListener.matchScore("PKR 500", "Rs 500 sent to Ali"));
        assertEquals(0, NayaPayListener.matchScore("Anything", ""));
        assertEquals(1, NayaPayListener.matchScore("Account CREDITED", "credited"));
        assertEquals(2, NayaPayListener.matchScore("Cha Ching", "Cha-Ching!"));
    }

    @Test public void discoversOnlyUnmatchedMoneyNotificationsFromConfiguredBanks() {
        assertTrue(NayaPayListener.shouldDiscover(true, 0, 0, "New format: Rs. 500 credited today"));
        assertTrue(NayaPayListener.shouldDiscover(true, 0, 0, "You earned 50 rupees today"));
        assertFalse(NayaPayListener.shouldDiscover(false, 0, 0, "Rs. 500 credited"));
        assertFalse(NayaPayListener.shouldDiscover(true, 2, 0, "Rs. 500 sent"));
        assertFalse(NayaPayListener.shouldDiscover(true, 0, 3, "Rs. 500 received"));
        assertFalse(NayaPayListener.shouldDiscover(true, 0, 0, "Earn 500 loyalty points"));
        assertFalse(NayaPayListener.shouldDiscover(true, 0, 0, "OTP 1234 for Rs. 500"));
        assertFalse(NayaPayListener.shouldDiscover(true, 0, 0, "Rs. 500 payment failed"));
    }

    @Test public void recognizesCurrencyWordsAndKeepsMultiAmountMessagesOutOfTheLedger() {
        assertEquals(500.0, NayaPayListener.parseAmount("Rupees 500 received"), 0.001);
        assertEquals(500.0, NayaPayListener.parseAmount("Reward Rs. 500."), 0.001);
        assertNull(NayaPayListener.parseAmount("Rs. 1.234 sent"));
        assertEquals(2500.50, NayaPayListener.parseAmount("2,500.50 rupees received"), 0.001);
        assertEquals(50.0, NayaPayListener.parseAmount("روپے 50"), 0.001);
        assertEquals(1250.0, NayaPayListener.parseAmount("PKR: 1,250 credited"), 0.001);
        assertFalse(NayaPayListener.hasMoneyAmount("We support rupees and 500 loyalty points"));
        assertFalse(NayaPayListener.hasMoneyAmount("Rs. 1,23 received"));
        assertTrue(NayaPayListener.shouldDiscover(true, 0, 0, "Rs. 100 paid. Balance Rs. 400"));
        assertNull(NayaPayListener.parseAmount("Rs. 100 paid. Balance Rs. 400"));
    }

    @Test public void similarUnknownFormatsDoNotRepeatForChangingAmounts() {
        assertTrue(NayaPayListener.similarDiscovery("Cashback earned", "Rs. 50 added", "Cashback earned", "Rs. 100 added"));
        assertTrue(NayaPayListener.similarDiscovery("Bonus credited", "500 rupees", "Credited bonus", "800 rupees"));
        assertFalse(NayaPayListener.similarDiscovery("Interest credited", "Rs. 50", "Payment reminder", "Rs. 500"));
    }

    @Test public void amountMustBeSinglePositiveCurrencyAmount() {
        assertEquals(1.0, NayaPayListener.parseAmount("Rs. 1 sent to Someone."), 0.001);
        assertEquals(4.0, NayaPayListener.parseAmount("Rs. 4 received from Someone."), 0.001);
        assertEquals(2500.50, NayaPayListener.parseAmount("PKR 2,500.50 credited"), 0.001);
        assertNull(NayaPayListener.parseAmount("Rs. 100 paid. Balance Rs. 400"));
        assertNull(NayaPayListener.parseAmount("Rs. 0 sent"));
        assertNull(NayaPayListener.parseAmount("Offer 500 points"));
        assertNull(NayaPayListener.parseAmount("Rs. 1,23 sent"));
    }
}
