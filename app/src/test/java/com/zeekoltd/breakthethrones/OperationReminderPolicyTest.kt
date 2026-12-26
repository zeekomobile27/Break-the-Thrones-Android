package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test
import com.zeekoltd.breakthethrones.OperationReminderPolicy.Group
import com.zeekoltd.breakthethrones.OperationReminderPolicy.Candidate

class OperationReminderPolicyTest {
    @Test fun exactMonotonicDeadlineAndTie() {
        val server = 1_800_000_000_000L
        val plan = OperationReminderPolicy.plan(server, 8000, 9000, listOf(
            Candidate(Group.ARMY, server+5000), Candidate(Group.WORK, server+5000),
            Candidate(Group.CARAVAN, server+12000), Candidate(Group.PROTECTION, server+1000)
        ))!!
        assertEquals(server+5000, plan.deadlineMs)
        assertEquals(13000L, plan.elapsedAtMs)
        assertEquals(setOf(Group.ARMY, Group.WORK), plan.groups)
    }
    @Test fun expiredIndefiniteAndStaleObservationsAreIgnored() {
        assertNull(OperationReminderPolicy.plan(100, 1000, 1001, listOf(Candidate(Group.WORK,101))))
        assertNull(OperationReminderPolicy.plan(100, 1000, 1000, emptyList()))
        val valid = listOf(Candidate(Group.WORK, 999999))
        assertNull(OperationReminderPolicy.plan(100, 1000, 999, valid))
        assertNull(OperationReminderPolicy.plan(100, 1000, 121001, valid))
        assertNull(OperationReminderPolicy.plan(100, 1000, 1000, valid+Candidate(Group.ARMY,-1)))
        assertNull(OperationReminderPolicy.plan(100, 1000, 1000, List(129){valid.first()}))
        assertNull(OperationReminderPolicy.plan(0, Long.MAX_VALUE-2, Long.MAX_VALUE-1,listOf(Candidate(Group.WORK,10))))
    }
    @Test fun replacedAndForeignBroadcastsCannotDeliver() {
        assertTrue(OperationReminderPolicy.matches("A","A","new","new"))
        assertFalse(OperationReminderPolicy.matches("B","A","new","new"))
        assertFalse(OperationReminderPolicy.matches("A","A","new","old"))
        assertFalse(OperationReminderPolicy.matches(null,"A","new","new"))
        assertFalse(OperationReminderPolicy.matches("A","A","",""))
    }
    @Test fun changedDeadlineAndCancellationUseNewSnapshotOnly() {
        fun calc(at: Long) = OperationReminderPolicy.plan(1000, 2000, 2100, listOf(Candidate(Group.WORK,at)))
        assertEquals(6000L, calc(5000)?.elapsedAtMs)
        assertEquals(3500L, calc(2500)?.elapsedAtMs)
        assertNull(calc(1100))
        assertFalse(OperationReminderPolicy.deliverable(6000,5999))
        assertTrue(OperationReminderPolicy.deliverable(6000,6000))
        assertTrue(OperationReminderPolicy.deliverable(6000,6000+86_400_000L))
        assertFalse(OperationReminderPolicy.deliverable(6000,6001+86_400_000L))
        assertFalse(OperationReminderPolicy.deliverable(-1,6000))
    }
}
