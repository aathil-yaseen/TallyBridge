package lk.tallybridge.correction;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import com.jayway.jsonpath.JsonPath;

import lk.tallybridge.database.TestDatabase;
import lk.tallybridge.ingestion.ImportService;
import lk.tallybridge.ledger.Account;
import lk.tallybridge.ledger.Ledger;
import lk.tallybridge.ledger.LedgerView.Balance;
import lk.tallybridge.money.Money;
import lk.tallybridge.security.SignedInClient;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;

import static org.assertj.core.api.Assertions.assertThat;

/** The LKR 75 example: DemoPay charged 525 instead of 450. Asha proposes the correction and Bala decides. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Import(TestDatabase.class)
class CorrectionApiTests {

	private static final String REPORT_HEADER = "transaction_id,type,order_ref,transaction_date,gross,fee,net,currency,payout_ref\n";
	private static final Map<String, String> FEE_PROBLEM = Map.of("type", "FEE_DIFFERENCE", "source", "DemoPay",
			"reference", "ORD-1", "reason", "The contract says 3%");

	@LocalServerPort
	private int port;

	@Autowired
	private JdbcClient jdbc;

	@Autowired
	private ImportService importService;

	@Autowired
	private Ledger ledger;

	private Map<String, RestTestClient> clients;

	@BeforeEach
	void uploadFiles() {
		clearTables();
		clients = Map.of("asha", SignedInClient.of(port, "asha"), "bala", SignedInClient.of(port, "bala"));
		upload("Demo Shop", "order_ref,order_date,provider,amount,currency\nORD-1,2026-11-01,DEMOPAY,15000.00,LKR\n");
		upload("DemoPay", REPORT_HEADER
				+ "TXN-1,PAYMENT,ORD-1,2026-11-01,15000.00,525.00,14475.00,LKR,DP-1\n"
				+ "TXN-2,REFUND,ORD-0,2026-11-01,-2000.00,0.00,-2000.00,LKR,DP-1\n");
		upload("Demo Bank", "bank_ref,credit_date,description,amount,currency\nBNK-1,2026-11-03,DEMOPAY DP-1,12475.00,LKR\n");
	}

	/** The ledger refuses to be cleared, so the test switches its protection off first. */
	@AfterEach
	void clearTables() {
		for (String action : List.of("disable", "enable")) {
			if (action.equals("enable")) {
				jdbc.sql("truncate journal_line, journal, correction, raw_record, import_batch").update();
			}
			jdbc.sql("alter table journal " + action + " trigger user").update();
			jdbc.sql("alter table journal_line " + action + " trigger user").update();
		}
	}

	@Test
	void writesInTheLedgerOnlyAfterAnotherPersonApproves() {
		String proposed = post("asha", "/api/corrections", FEE_PROBLEM, 201);
		assertThat(this.<String>read(proposed, "$.status")).isEqualTo("PROPOSED");
		assertThat(this.<String>read(proposed, "$.amount")).isEqualTo("LKR 75.00");
		assertThat(this.<List<String>>read(proposed, "$.lines[*].account"))
				.containsExactly("TO_RECOVER_FROM_PROVIDER", "PAYMENT_FEES");
		assertThat(ledger.view().journals()).isEmpty();

		String approved = post("bala", path(proposed, "approve"), Map.of(), 200);

		assertThat(this.<String>read(approved, "$.status")).isEqualTo("APPROVED");
		assertThat(this.<String>read(approved, "$.proposedBy")).isEqualTo("asha");
		assertThat(this.<String>read(approved, "$.decidedBy")).isEqualTo("bala");
		assertThat(ledger.view().balances()).containsExactly(
				new Balance(Account.PAYMENT_FEES, lkr("0.00"), lkr("75.00")),
				new Balance(Account.TO_RECOVER_FROM_PROVIDER, lkr("75.00"), lkr("0.00")));
		clients.get("asha").get().uri("/api/ledger").exchange().expectStatus().isOk().expectBody()
				.jsonPath("$.journals[0].lines[0].amount").isEqualTo("LKR 75.00");
	}

	@Test
	void nobodyDecidesTheirOwnCorrection() {
		String proposed = post("asha", "/api/corrections", FEE_PROBLEM, 201);

		assertThat(post("asha", path(proposed, "approve"), Map.of(), 403)).contains("another person must decide");
		post("asha", path(proposed, "reject"), Map.of("note", "Changed my mind"), 403);

		assertThat(ledger.view().journals()).isEmpty();
	}

	@Test
	void aRejectedCorrectionNeverReachesTheLedgerAndCanBeProposedAgain() {
		String proposed = post("asha", "/api/corrections", FEE_PROBLEM, 201);
		post("bala", path(proposed, "reject"), Map.of("note", " "), 400);

		String rejected = post("bala", path(proposed, "reject"), Map.of("note", "Please attach the contract"), 200);

		assertThat(this.<String>read(rejected, "$.decisionNote")).isEqualTo("Please attach the contract");
		assertThat(post("bala", path(proposed, "approve"), Map.of(), 409)).contains("already REJECTED");
		assertThat(ledger.view().journals()).isEmpty();
		post("asha", "/api/corrections", FEE_PROBLEM, 201);
	}

	@Test
	void oneProblemIsCorrectedOnlyOnce() {
		String proposed = post("asha", "/api/corrections", FEE_PROBLEM, 201);
		assertThat(post("bala", "/api/corrections", FEE_PROBLEM, 409)).contains("already has a correction");
		post("bala", path(proposed, "approve"), Map.of(), 200);

		post("asha", "/api/corrections", FEE_PROBLEM, 409);
		post("bala", path(proposed, "approve"), Map.of(), 409);

		assertThat(ledger.view().journals()).hasSize(1);
	}

	@Test
	void writesOnlyOneJournalWhenApprovedManyTimesAtTheSameMoment() throws Exception {
		String path = path(post("asha", "/api/corrections", FEE_PROBLEM, 201), "approve");
		CountDownLatch start = new CountDownLatch(1);
		List<Future<Integer>> answers = new ArrayList<>();
		try (ExecutorService threads = Executors.newFixedThreadPool(8)) {
			for (int i = 0; i < 8; i++) {
				answers.add(threads.submit(() -> {
					start.await();
					return send("bala", path, Map.of()).getStatus().value();
				}));
			}
			start.countDown();
		}

		List<Integer> statuses = new ArrayList<>();
		for (Future<Integer> answer : answers) {
			statuses.add(answer.get());
		}
		assertThat(statuses).containsExactlyInAnyOrder(200, 409, 409, 409, 409, 409, 409, 409);
		assertThat(ledger.view().journals()).hasSize(1);
	}

	@Test
	void aReversalNeedsApprovalAndCancelsTheFirstJournal() {
		String original = post("asha", "/api/corrections", FEE_PROBLEM, 201);
		post("bala", path(original, "reverse"), Map.of("reason", "Too early"), 409);
		post("bala", path(original, "approve"), Map.of(), 200);

		String reversal = post("bala", path(original, "reverse"), Map.of("reason", "DemoPay sent a new contract"), 201);
		post("asha", path(original, "reverse"), Map.of("reason", "Again"), 409);
		post("bala", path(reversal, "approve"), Map.of(), 403);
		assertThat(ledger.view().journals()).hasSize(1);
		post("asha", path(reversal, "approve"), Map.of(), 200);

		assertThat(ledger.view().journals()).hasSize(2);
		assertThat(ledger.view().balances()).allSatisfy(balance -> assertThat(balance.debits()).isEqualTo(balance.credits()));
		String all = clients.get("asha").get().uri("/api/corrections").exchange().expectStatus().isOk()
				.expectBody(String.class).returnResult().getResponseBody();
		assertThat(this.<List<String>>read(all, "$[*].status")).containsExactly("REVERSED", "APPROVED");
		post("asha", path(reversal, "reverse"), Map.of("reason", "Undo the undo"), 409);
		post("asha", "/api/corrections", FEE_PROBLEM, 201);
	}

	@Test
	void refusesApprovalWhenANewFileChangedTheProblem() {
		String proposed = post("asha", "/api/corrections", FEE_PROBLEM, 201);
		upload("DemoPay", REPORT_HEADER + "TXN-1,PAYMENT,ORD-1,2026-11-01,15000.00,450.00,14550.00,LKR,DP-1\n");

		assertThat(post("bala", path(proposed, "approve"), Map.of(), 409)).contains("The problem has changed");
		assertThat(ledger.view().journals()).isEmpty();
	}

	@Test
	void explainsWhyAProposalIsRefused() {
		assertThat(post("asha", "/api/corrections", with("reference", "ORD-9"), 404)).contains("no such problem");
		assertThat(post("asha", "/api/corrections", with("reason", ""), 400)).contains("reason is required");
		assertThat(post("asha", "/api/corrections", Map.of("type", "LATE_PAYOUT", "source", "DemoPay", "reference",
				"DP-1", "reason", "Late"), 400)).contains("nothing to correct");
		post("asha", "/api/corrections", with("type", "SOMETHING"), 400);
		post("bala", "/api/corrections/999999/approve", Map.of(), 404);
	}

	private static Map<String, String> with(String field, String value) {
		Map<String, String> changed = new java.util.HashMap<>(FEE_PROBLEM);
		changed.put(field, value);
		return changed;
	}

	private String path(String correction, String action) {
		return "/api/corrections/" + this.<Integer>read(correction, "$.id") + "/" + action;
	}

	private String post(String user, String path, Map<String, String> body, int expectedStatus) {
		EntityExchangeResult<String> answer = send(user, path, body);
		assertThat(answer.getStatus().value()).as(answer.getResponseBody()).isEqualTo(expectedStatus);
		return answer.getResponseBody();
	}

	private EntityExchangeResult<String> send(String user, String path, Map<String, String> body) {
		return clients.get(user).post().uri(path).contentType(MediaType.APPLICATION_JSON).body(body)
				.exchange().expectBody(String.class).returnResult();
	}

	private <T> T read(String json, String path) {
		return JsonPath.read(json, path);
	}

	private void upload(String source, String content) {
		importService.importFile(source, "file.csv", content.getBytes(StandardCharsets.UTF_8));
	}

	private static Money lkr(String amount) {
		return Money.of(amount, "LKR");
	}

}
