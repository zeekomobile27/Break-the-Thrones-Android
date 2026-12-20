package com.zeekoltd.breakthethrones

import org.junit.Assert.*
import org.junit.Test

class MilitaryArchiveNavigationTest {
    @Test fun realmMustBeExplicitAndEqual(){
        assertTrue(canLocateMilitaryReport("demo-realm-1","demo-realm-1",true))
        assertFalse(canLocateMilitaryReport("demo-realm-1","demo-realm-2",true))
        assertFalse(canLocateMilitaryReport(null,"demo-realm-1",true))
        assertFalse(canLocateMilitaryReport(null,null,true))
        assertFalse(canLocateMilitaryReport("demo-realm-1","demo-realm-1",false))
    }
    @Test fun referenceLookupCanFindArchivedMailButNeverDifferentReport(){
        assertTrue(militaryMailMatches("a","a",true,"ARCHIVED",1))
        assertFalse(militaryMailMatches("b","a",false,"UNREAD",0))
        assertFalse(militaryMailMatches(null,"a",false,"UNREAD",0))
        assertFalse(militaryMailMatches("a",null,true,"ARCHIVED",0))
        assertTrue(militaryMailMatches("a",null,true,"ARCHIVED",2))
        assertFalse(militaryMailMatches(null,null,true,"UNREAD",1))
        assertTrue(militaryMailMatches(null,null,false,"UNREAD",1))
        assertTrue(militaryMailMatches(null,null,true,"UNREAD",1,legacyMilitary=true))
    }
    @Test fun pagesClampAfterFilteringOrRetention(){
        assertEquals(ArchivePage(0,1,0,0),archivePage(0,9,6))
        assertEquals(ArchivePage(3,4,18,24),archivePage(24,100,6))
        assertEquals(ArchivePage(1,2,6,7),archivePage(7,3,6))
        assertEquals(ArchivePage(0,1,0,4),archivePage(4,-1,6))
    }
}
