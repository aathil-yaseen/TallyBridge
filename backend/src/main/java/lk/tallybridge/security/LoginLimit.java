package lk.tallybridge.security;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Stops guessing: one address may send only a few wrong passwords in a while. The counts are in memory, so they
 * start again with the application.
 */
class LoginLimit {

	static final int WRONG_PASSWORDS_ALLOWED = 10;
	static final Duration WINDOW = Duration.ofMinutes(15);

	private static final int CLEAN_UP_SIZE = 10_000;

	private record Tries(int count, Instant end) {
	}

	private final Map<String, Tries> triesByAddress = new ConcurrentHashMap<>();
	private final Clock clock;

	LoginLimit(Clock clock) {
		this.clock = clock;
	}

	/**
	 * Counts the try before the password is checked, so that many tries at the same moment cannot pass together.
	 *
	 * @return false if this address must wait
	 */
	boolean tryNow(String address) {
		Instant now = clock.instant();
		if (triesByAddress.size() >= CLEAN_UP_SIZE) {
			triesByAddress.values().removeIf(tries -> !now.isBefore(tries.end()));
		}
		Tries tries = triesByAddress.compute(address, (key, old) -> old == null || !now.isBefore(old.end())
				? new Tries(1, now.plus(WINDOW))
				: new Tries(Math.min(old.count(), WRONG_PASSWORDS_ALLOWED) + 1, old.end()));
		return tries.count() <= WRONG_PASSWORDS_ALLOWED;
	}

	/** The password was correct, so this try does not count. Earlier wrong ones still do. */
	void forgetOne(String address) {
		triesByAddress.computeIfPresent(address,
				(key, tries) -> tries.count() <= 1 ? null : new Tries(tries.count() - 1, tries.end()));
	}

}
