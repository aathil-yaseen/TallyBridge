package lk.tallybridge.security;

import java.util.Map;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** The passwords of the demo people, by username. They come from the private settings file. */
@ConfigurationProperties("tallybridge")
record DemoPasswords(Map<String, String> demoPasswords) {

	private static final int MIN_LENGTH = 12;

	DemoPasswords {
		demoPasswords = demoPasswords == null ? Map.of() : Map.copyOf(demoPasswords);
		demoPasswords.forEach((username, password) -> {
			if (password.length() < MIN_LENGTH) {
				throw new IllegalArgumentException(
						"The password for " + username + " needs at least " + MIN_LENGTH + " letters");
			}
		});
	}

	/** Records print all their values. This one must not. */
	@Override
	public String toString() {
		return "DemoPasswords" + demoPasswords.keySet();
	}

}
