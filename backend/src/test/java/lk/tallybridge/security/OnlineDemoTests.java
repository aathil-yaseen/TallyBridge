package lk.tallybridge.security;

import lk.tallybridge.database.TestDatabase;

import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

import static lk.tallybridge.security.SignedInClient.CSRF_COOKIE;
import static lk.tallybridge.security.SignedInClient.CSRF_HEADER;
import static lk.tallybridge.security.SignedInClient.SESSION;
import static lk.tallybridge.security.SignedInClient.cookie;
import static lk.tallybridge.security.SignedInClient.signIn;
import static org.assertj.core.api.Assertions.assertThat;

/** Starts the application with the settings of the public demo, but with a temporary database. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT,
		properties = { "DEMO_DATABASE_URL=not-used", "server.address=127.0.0.1" })
@ActiveProfiles("online")
@Import(TestDatabase.class)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class OnlineDemoTests {

	@LocalServerPort
	private int port;

	@Test
	void tellsVisitorsHowToSignIn() {
		SignedInClient.builder(port).build().get().uri("/api/me").exchange().expectStatus().isOk().expectBody()
				.jsonPath("$.username").isEmpty()
				.jsonPath("$.uploadsAllowed").isEqualTo(false)
				.jsonPath("$.demoPeople[0].username").isEqualTo("asha")
				.jsonPath("$.demoPeople[1].username").isEqualTo("bala");
	}

	@Test
	void alreadyHoldsTheSampleData() {
		client().get().uri("/api/matching").exchange().expectStatus().isOk().expectBody()
				.jsonPath("$.summary.orders").isEqualTo(300)
				.jsonPath("$.summary.matched").isEqualTo(276)
				.jsonPath("$.summary.problems").isEqualTo(21);
	}

	@Test
	void refusesUploads() {
		MultiValueMap<String, Object> form = new LinkedMultiValueMap<>();
		form.add("source", "Demo Bank");
		form.add("file", new ByteArrayResource("anything".getBytes()) {
			@Override
			public String getFilename() {
				return "bank.csv";
			}
		});
		client().post().uri("/api/imports").contentType(MediaType.MULTIPART_FORM_DATA).body(form).exchange()
				.expectStatus().isForbidden().expectBody()
				.jsonPath("$.detail").isEqualTo("Uploads are switched off in the online demo");
	}

	@Test
	void sendsTheSessionCookieOnlyOverHttps() {
		assertThat(cookie(signIn(port, "asha", "online-demo-asha"), SESSION).isSecure()).isTrue();
	}

	/** Runs last, because after this nobody on this computer can sign in to this test application. */
	@Test
	@Order(Integer.MAX_VALUE)
	void stopsAfterTooManyWrongPasswords() {
		for (int i = 0; i < LoginLimit.WRONG_PASSWORDS_ALLOWED; i++) {
			assertThat(signIn(port, "asha", "wrong-password").getStatus().value()).isEqualTo(401);
		}

		EntityExchangeResult<Void> answer = signIn(port, "asha", "online-demo-asha");

		assertThat(answer.getStatus().value()).isEqualTo(429);
		assertThat(answer.getResponseHeaders().getFirst("Retry-After")).isEqualTo("900");
		assertThat(answer.getResponseCookies()).doesNotContainKey(SESSION);
	}

	private RestTestClient client() {
		EntityExchangeResult<Void> answer = signIn(port, "asha", "online-demo-asha");
		String csrf = cookie(answer, CSRF_COOKIE).getValue();
		return SignedInClient.builder(port)
				.defaultCookie(SESSION, cookie(answer, SESSION).getValue())
				.defaultCookie(CSRF_COOKIE, csrf)
				.defaultHeader(CSRF_HEADER, csrf)
				.build();
	}

}
