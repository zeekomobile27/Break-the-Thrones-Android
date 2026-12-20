package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class TroopReceiptTest {
    @Test fun receiptPreservesEachTierAndAcceptsWallsOnly(){
        val rows=listOf(TroopReceiptRow("ARCHER:3",101,8),TroopReceiptRow("INFANTRY:1",99,7))
        assertTrue(validTroopReceipt(rows,200,15,"VICTORY"))
        assertTrue(validTroopReceipt(emptyList(),0,0,"DEFEAT"))
        assertTrue(validTroopReceipt(listOf(TroopReceiptRow("CAVALRY:1",100,25)),100,25,"DEFEAT"))
        assertTrue(validTroopReceipt(listOf(TroopReceiptRow("CAVALRY:1",100,0)),100,0,"RECALLED"))
    }
    @Test fun mismatchedOrInventedTierAndWoundsRejected(){
        for(row in listOf(TroopReceiptRow("CAVALRY:2",100,7),TroopReceiptRow("SIEGE:1",100,8),
            TroopReceiptRow("ARCHER:11",100,8),TroopReceiptRow("ARCHER:1",99,7),
            TroopReceiptRow("ARCHER:1",-100,8)))assertFalse(validTroopReceipt(listOf(row),100,8,"VICTORY"))
        assertFalse(validTroopReceipt(listOf(TroopReceiptRow("ARCHER:1",100,8)),100,8,"RECALLED"))
        assertFalse(validTroopReceipt(List(2){TroopReceiptRow("ARCHER:1",50,4)},100,8,"VICTORY"))
        assertFalse(validTroopReceipt(emptyList(),100,0,"RECALLED"))
    }
}
