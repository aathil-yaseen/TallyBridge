package lk.tallybridge.security;

import java.util.Map;

import lk.tallybridge.database.TestDatabase;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;

import static lk.tallybridge.security.SignedInClient.CSRF_COOKIE;
import static lk.tallybridge.security.SignedInClient.CSRF_HEADER;
import static lk.tallybridge.security.SignedInClient.SESSION;
import static lk.tallybridge.security.SignedInClient.cookie;
import static lk.tallybridge.security.SignedInClient.signIn;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Import(TestDatabase.class)
class LoginTests {

	@LocalServerPort
	private int port;

	@Autowired
	private JdbcClient jdbc;

	@ParameterizedTest
	@ValueSource(strings = { "/api/matching", "/api/ledger", "/api/corrections", "/anything-else" })
	void showsNothingWithoutSigningIn(String path) {
		visitor().get().uri(path).exchange().expectStatus().isUnauthorized().expectBody().isEmpty();
	}

	@Test
	void showsTheLoginScreenToEveryone() {
		visitor().get().uri("/").exchange().expectStatus().isOk().expectBody(String.class)
				.value(page -> assertThat(page).contains("Test page"));
		visitor().get().uri("/assets/no-such-file.js").exchange().expectStatus().isNotFound();
		visitor().post().uri("/").exchange().expectStatus().isForbidden();
	}

	@Test
	void theOldNameHeaderNoLongerWorks() {
		visitor().get().uri("/api/corrections").header("X-Demo-User", "asha").exchange().expectStatus().isUnauthorized();
	}

	@Test
	void knowsWhoSignedIn() {
		visitor().get().uri("/api/me").exchange().expectStatus().isOk().expectBody().jsonPath("$.username").isEmpty();
		SignedInClient.of(port, "bala").get().uri("/api/me").exchange().expectBody().jsonPath("$.username").isEqualTo("bala");
	}

	@ParameterizedTest
	@CsvSource({ "asha,wrong-password", "asha,bala-for-tests-only", "nobody,asha-for-tests-only", "asha,''" })
	void refusesAWrongNameOrPasswordInTheSameWay(String username, String password) {
		EntityExchangeResult<Void> answer = signIn(port, username, password);

		assertThat(answer.getStatus().value()).isEqualTo(401);
		assertThat(answer.getResponseCookies()).doesNotContainKey(SESSION);
	}

	@Test
	void protectsTheSessionCookie() {
		ResponseCookie session = cookie(signIn(port, "asha", "asha-for-tests-only"), SESSION);

		assertThat(session.isHttpOnly()).isTrue();
		assertThat(session.getSameSite()).isEqualToIgnoringCase("strict");
	}

	@Test
	void refusesAChangeWithoutTheCsrfToken() {
		EntityExchangeResult<Void> answer = signIn(port, "asha", "asha-for-tests-only");
		RestTestClient withoutToken = SignedInClient.builder(port)
				.defaultCookie(SESSION, cookie(answer, SESSION).getValue())
				.defaultCookie(CSRF_COOKIE, cookie(answer, CSRF_COOKIE).getValue())
				.build();

		withoutToken.get().uri("/api/corrections").exchange().expectStatus().isOk();
		withoutToken.post().uri("/api/corrections").contentType(MediaType.APPLICATION_JSON).body("{}").exchange()
				.expectStatus().isForbidden();
		withoutToken.post().uri("/api/corrections").header(CSRF_HEADER, "guess").contentType(MediaType.APPLICATION_JSON)
				.body("{}").exchange().expectStatus().isForbidden();
	}

	@Test
	void signingOutEndsTheSession() {
		RestTestClient asha = SignedInClient.of(port, "asha");
		asha.get().uri("/api/ledger").exchange().expectStatus().isOk();

		asha.post().uri("/api/logout").exchange().expectStatus().isNoContent();

		asha.get().uri("/api/ledger").exchange().expectStatus().isUnauthorized();
	}

	@Test
	void savesOnlyAHashOfThePassword() {
		assertThat(jdbc.sql("select password_hash from app_user").query(String.class).list())
				.hasSize(2)
				.allSatisfy(hash -> assertThat(hash).startsWith("{bcrypt}").doesNotContain("for-tests-only"));
	}

	@Test
	void refusesShortPasswordsAndNeverPrintsThem() {
		assertThatThrownBy(() -> new DemoPasswords(Map.of("asha", "short"))).hasMessageContaining("at least 12")
				.hasMessageNotContaining("short");
		assertThat(new DemoPasswords(Map.of("asha", "a-secret-password"))).asString().doesNotContain("secret");
	}

	private RestTestClient visitor() {
		return SignedInClient.builder(port).build();
	}

}
