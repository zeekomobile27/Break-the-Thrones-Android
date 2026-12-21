package com.zeekoltd.breakthethrones

import org.junit.Assert.assertEquals
import org.junit.Test

class WorkOrderPresentationTest {
    @Test fun neverOffersAnotherWholeItemAfterDeadline() {
        assertEquals(1, WorkOrderPresentation.maxQuantity(1, 300000, 99))
        assertEquals(2, WorkOrderPresentation.maxQuantity(600000, 300000, 99))
        assertEquals(3, WorkOrderPresentation.maxQuantity(600001, 300000, 99))
    }

    @Test fun respectsOwnedStockAndBoundedPlanSize() {
        assertEquals(2, WorkOrderPresentation.maxQuantity(3000000, 300000, 2))
        assertEquals(1000, WorkOrderPresentation.maxQuantity(Long.MAX_VALUE, 300000, Int.MAX_VALUE))
        assertEquals(0, WorkOrderPresentation.maxQuantity(0, 300000, 10))
        assertEquals(0, WorkOrderPresentation.maxQuantity(300000, 0, 10))
        assertEquals(0, WorkOrderPresentation.maxQuantity(300000, 300000, 0))
    }
}
