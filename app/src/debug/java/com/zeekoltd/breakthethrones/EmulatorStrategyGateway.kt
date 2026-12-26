package com.zeekoltd.breakthethrones

import org.json.JSONObject
import java.io.IOException

/** Debug-only transport implementing the common interface. Loopback test accounts only.
 * No production credentials, no GameState, no offline save import and no release route.
 * Optional demo journal persists session and pending request; default is memory only.
 */
class EmulatorStrategyGateway(journal: DemoSessionJournal? = null,local: LocalCouncilTransport? = null, stage: ConnectedCallableTransport? = null) : StrategyGateway {
    private val demo = BackendDemoClient(journal,local,stage)
    private var uid: String? = null
    private var closed = false
    private fun <T> call(block: () -> T): T {
        if (closed) throw IOException("ENGINE_CLOSED")
        return try { block() } catch (e: BackendDemoClient.ApiError) {
            throw StrategyApiError(e.status, e.message ?: "EMULATOR_API_ERROR")
        }
    }
    private fun convert(s: BackendDemoClient.Snapshot): StrategySnapshot =
        StrategySnapshot(s.state, s.serverMs, s.receivedElapsedMs, s.derived)
    @Synchronized override fun openProfile(): String = call {
        uid ?: demo.openOrResumeDemo().also { uid = it }
    }
    @Synchronized override fun snapshot(): StrategySnapshot? = call { demo.snapshot()?.let(::convert) }
    @Synchronized override fun sync(): StrategySnapshot = call {
        if (demo.hasPending()) throw IOException("EMULATOR_OPERATION_PENDING")
        convert(demo.sync())
    }
    @Synchronized override fun accountProfile(): JSONObject = call { demo.accountProfile() }
    @Synchronized override fun catalog(): JSONObject = call { demo.catalog() }
    @Synchronized override fun recoveryStatus(): JSONObject = call { demo.recoveryStatus() }
    @Synchronized override fun recoverDeadlines(): JSONObject = call { demo.recoverDeadlines() }
    @Synchronized override fun preview(action: JSONObject): JSONObject = call { demo.preview(action) }
    @Synchronized override fun execute(action: JSONObject): JSONObject = call { demo.execute(action) }
    @Synchronized override fun hasPending(): Boolean = call { demo.hasPending() }
    @Synchronized override fun retryPending(): JSONObject = call { demo.retryPending() }
    @Synchronized override fun pendingStatus(): JSONObject = call { demo.pendingStatus() }
    @Synchronized override fun closePending(): JSONObject = call { demo.closePending() }
    @Synchronized fun joinWorld(): StrategySnapshot = call { convert(demo.join()) }
    @Synchronized fun regionalSeat(region:Int,awardWeek:Long?=null):JSONObject = call { demo.regionalSeat(region,awardWeek) }
    @Synchronized fun worldTile(x:Int,y:Int):JSONObject = call { demo.worldTile(x,y) }
    @Synchronized fun sectorTraffic(cx:Int,cy:Int):JSONObject = call { demo.sectorTraffic(cx,cy) }
    @Synchronized fun sector(cx: Int, cy: Int, after: String? = null): JSONObject = call { demo.sector(cx, cy, after) }
    @Synchronized fun kingdoms(): JSONObject = call { demo.kingdoms() }
    @Synchronized fun compensations(): JSONObject = call { demo.compensations() }
    @Synchronized fun claimCompensation(id:String,revision:Long): JSONObject = call { demo.claimCompensation(id,revision) }
    @Synchronized override fun royalMailSummary(): JSONObject = call { demo.royalMailSummary() }
    @Synchronized fun royalDispatches(): JSONObject = call { demo.royalDispatches() }
    @Synchronized fun royalDispatchAction(command: JSONObject): JSONObject = call { demo.royalDispatchAction(command) }
    @Synchronized fun royalCourt(): JSONObject = call { demo.royalCourt() }
    @Synchronized fun royalCourtAction(command: JSONObject): JSONObject = call { demo.royalCourtAction(command) }
    @Synchronized fun allianceExchange(marketTag: String? = null): JSONObject = call { demo.allianceExchange(marketTag) }
    @Synchronized fun allianceRally(): JSONObject = call { demo.allianceRally() }
    @Synchronized fun diplomacy(partner: String? = null): JSONObject = call { demo.diplomacy(partner) }
    @Synchronized fun diplomacyAction(command: JSONObject): JSONObject = call { demo.diplomacyAction(command) }
    @Synchronized fun palaceSiegeReport(weekId: Long): JSONObject = call { demo.palaceSiegeReport(weekId) }
    @Synchronized fun palacePrizes(weekId: Long): JSONObject = call { demo.palacePrizes(weekId) }
    @Synchronized fun palace(): JSONObject = call { demo.palace() }
    @Synchronized fun palaceAction(type: String, weekId: Long): JSONObject = call { demo.palaceAction(type, weekId) }
    @Synchronized fun alliance(tag: String? = null): JSONObject = call { demo.alliance(tag) }
    @Synchronized fun allianceDirectory(prefix: String = "", after: String? = null): JSONObject =
        call { demo.allianceDirectory(prefix, after) }
    @Synchronized fun allianceAction(operationId: String, command: JSONObject): JSONObject =
        call { demo.allianceAction(operationId, command) }
    @Synchronized fun allianceDashboard(): JSONObject = call { demo.allianceDashboard() }
    @Synchronized fun allianceTerritory(page:Int): JSONObject = call { demo.allianceTerritory(page) }
    @Synchronized fun allianceProjects(): JSONObject = call { demo.allianceProjects() }
    @Synchronized fun donateAllianceProject(operationId: String, donation: JSONObject): JSONObject =
        call { demo.donateAllianceProject(operationId, donation) }
    @Synchronized fun allianceHelp(): JSONObject = call { demo.allianceHelp() }
    @Synchronized fun requestAllianceHelp(jobId: String): JSONObject = call { demo.requestAllianceHelp(jobId) }
    @Synchronized fun giveAllianceHelp(ownerId: String, jobId: String): JSONObject = call { demo.giveAllianceHelp(ownerId, jobId) }
    @Synchronized fun allianceCharters(after:String?):JSONObject = call { demo.allianceCharters(after) }
    @Synchronized fun previewAllianceCharter(command:JSONObject,revision:Long):JSONObject = call { demo.previewAllianceCharter(command,revision) }
    @Synchronized fun allianceCharterAction(command:JSONObject,revision:Long):JSONObject = call { demo.allianceCharterAction(command,revision) }
    @Synchronized fun royalEvents(): JSONObject = call { demo.royalEvents() }
    @Synchronized fun frontierRegion(region: Int): JSONObject = call { demo.frontierRegion(region) }
    @Synchronized fun province(region: Int): JSONObject = call { demo.province(region) }
    @Synchronized fun previewProvince(command: JSONObject, revision: Long, provinceRevision: Long): JSONObject =
        call { demo.previewProvince(command, revision, provinceRevision) }
    @Synchronized fun provinceAction(command: JSONObject, revision: Long, provinceRevision: Long): JSONObject =
        call { demo.provinceAction(command, revision, provinceRevision) }
    @Synchronized fun advancePracticeHours(hours:Int) = call { demo.advancePracticeHours(hours) }
    @Synchronized override fun close() { closed = true; uid = null; demo.close() }
}
