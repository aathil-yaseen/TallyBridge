package lk.tallybridge.security;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.test.web.servlet.client.EntityExchangeResult;
import org.springframework.test.web.servlet.client.RestTestClient;

import static org.assertj.core.api.Assertions.assertThat;

/** Signs in over HTTP like a browser does, and gives a client that sends the cookies back. */
public final class SignedInClient {

	static final String SESSION = "JSESSIONID";
	static final String CSRF_COOKIE = "XSRF-TOKEN";
	static final String CSRF_HEADER = "X-XSRF-TOKEN";

	private SignedInClient() {
	}

	public static RestTestClient of(int port, String username) {
		EntityExchangeResult<Void> answer = signIn(port, username, username + "-for-tests-only");
		assertThat(answer.getStatus().value()).isEqualTo(204);
		String csrf = cookie(answer, CSRF_COOKIE).getValue();
		return builder(port)
				.defaultCookie(SESSION, cookie(answer, SESSION).getValue())
				.defaultCookie(CSRF_COOKIE, csrf)
				.defaultHeader(CSRF_HEADER, csrf)
				.build();
	}

	static EntityExchangeResult<Void> signIn(int port, String username, String password) {
		RestTestClient client = builder(port).build();
		String csrf = cookie(client.get().uri("/api/me").exchange().returnResult(Void.class), CSRF_COOKIE).getValue();
		return client.post().uri("/api/login")
				.cookie(CSRF_COOKIE, csrf)
				.header(CSRF_HEADER, csrf)
				.contentType(MediaType.APPLICATION_FORM_URLENCODED)
				.body("username=" + username + "&password=" + password)
				.exchange()
				.returnResult(Void.class);
	}

	static RestTestClient.Builder<?> builder(int port) {
		return RestTestClient.bindToServer().baseUrl("http://127.0.0.1:" + port);
	}

	/** Signing in first removes the old CSRF cookie and then sets a new one. Like a browser, we keep the last. */
	static ResponseCookie cookie(EntityExchangeResult<?> answer, String name) {
		assertThat(answer.getResponseCookies()).containsKey(name);
		return answer.getResponseCookies().get(name).getLast();
	}

}
