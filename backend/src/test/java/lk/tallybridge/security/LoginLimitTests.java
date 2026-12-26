package lk.tallybridge.security;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class LoginLimitTests {

	private Instant now = Instant.parse("2026-12-01T05:00:00Z");

	private final LoginLimit limit = new LoginLimit(new Clock() {

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return now;
		}

	});

	@Test
	void stopsOneAddressAfterTooManyWrongPasswords() {
		useAllTries("10.0.0.1");

		assertThat(limit.tryNow("10.0.0.1")).isFalse();
		assertThat(limit.tryNow("10.0.0.2")).isTrue();
	}

	@Test
	void letsTheAddressTryAgainLater() {
		useAllTries("10.0.0.1");

		now = now.plus(LoginLimit.WINDOW).minusSeconds(1);
		assertThat(limit.tryNow("10.0.0.1")).isFalse();
		now = now.plusSeconds(1);
		assertThat(limit.tryNow("10.0.0.1")).isTrue();
	}

	@Test
	void aCorrectPasswordDoesNotCountAndDoesNotRemoveWrongOnes() {
		for (int i = 0; i < 100; i++) {
			assertThat(limit.tryNow("10.0.0.1")).isTrue();
			limit.forgetOne("10.0.0.1");
		}
		IntStream.range(1, LoginLimit.WRONG_PASSWORDS_ALLOWED).forEach(i -> limit.tryNow("10.0.0.1"));
		assertThat(limit.tryNow("10.0.0.1")).isTrue();
		limit.forgetOne("10.0.0.1");

		assertThat(limit.tryNow("10.0.0.1")).isTrue();
		assertThat(limit.tryNow("10.0.0.1")).isFalse();
	}

	private void useAllTries(String address) {
		for (int i = 0; i < LoginLimit.WRONG_PASSWORDS_ALLOWED; i++) {
			assertThat(limit.tryNow(address)).isTrue();
		}
	}

}
